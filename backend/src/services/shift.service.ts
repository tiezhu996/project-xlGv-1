import { Op, type WhereOptions } from 'sequelize';
import { Shift, Employee, Store } from '../models/index.js';
import { ShiftType, UserRole } from '../constants/enums.js';
import { getPagination } from '../utils/pagination.js';
import { storeScope } from './scope.service.js';
import type { AuthUser } from '../types/request.js';

export const STANDARD_MONTH_HOURS = 174;

export async function listShifts(query: Record<string, unknown>, user?: AuthUser) {
  const { page, pageSize, limit, offset } = getPagination(query);
  const where: WhereOptions = { ...storeScope(user) };
  if (query.storeId) Object.assign(where, { storeId: query.storeId });
  if (query.shiftType) Object.assign(where, { shiftType: query.shiftType });
  if (query.startDate && query.endDate) Object.assign(where, { date: { [Op.between]: [query.startDate, query.endDate] } });
  const { rows, count } = await Shift.findAndCountAll({ where, limit, offset, include: [{ model: Employee, as: 'employee' }, Store], order: [['date', 'ASC']] });
  return { list: rows, total: count, page, pageSize };
}

export async function createShift(payload: Record<string, unknown>) {
  return Shift.create(payload as never);
}

export async function updateShift(id: number, payload: Record<string, unknown>) {
  const shift = await Shift.findByPk(id);
  if (!shift) throw Object.assign(new Error('排班不存在'), { status: 404 });
  return shift.update(payload);
}

export async function autoGenerateShifts(storeId: number, date: string) {
  const employees = await Employee.findAll({ where: { storeId }, limit: 6 });
  const types = ['MORNING', 'AFTERNOON', 'NIGHT'] as const;
  return Promise.all(
    employees.map((employee, index) =>
      Shift.create({
        employeeId: employee.id,
        storeId,
        date,
        shiftType: types[index % types.length],
        startTime: index % 3 === 0 ? '08:00:00' : index % 3 === 1 ? '13:00:00' : '18:00:00',
        endTime: index % 3 === 0 ? '13:00:00' : index % 3 === 1 ? '18:00:00' : '23:00:00',
        status: 'PENDING'
      })
    )
  );
}

function durationHours(shift: Shift) {
  if (shift.shiftType === ShiftType.REST) return 0;
  const [sh, sm, ss] = shift.startTime.split(':').map(Number);
  const [eh, em, es] = shift.endTime.split(':').map(Number);
  const start = sh + sm / 60 + ss / 3600;
  let end = eh + em / 60 + es / 3600;
  if (end <= start) end += 24; // 跨天班次
  return end - start;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

export function resolveMonthRange(rawMonth: unknown, now = new Date()) {
  const fallback = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = rawMonth === undefined || rawMonth === null || rawMonth === '' ? fallback : String(rawMonth);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw httpError(400, '月份格式应为 YYYY-MM');
  const [year, mon] = month.split('-').map(Number);
  const lastDay = String(new Date(year, mon, 0).getDate()).padStart(2, '0');
  // 严格按自然月首日~末日过滤，不偏移不截断
  return { month, startDate: `${month}-01`, endDate: `${month}-${lastDay}` };
}

export async function getWorkHours(query: Record<string, unknown>, user?: AuthUser) {
  const { month, startDate, endDate } = resolveMonthRange(query.month);

  const where: WhereOptions = { date: { [Op.between]: [startDate, endDate] } };
  if (user?.role === UserRole.EMPLOYEE) {
    Object.assign(where, { employeeId: user.employeeId ?? -1 });
  } else if (user?.role === UserRole.MANAGER) {
    Object.assign(where, { storeId: user.storeId ?? -1 });
    if (query.employeeId) Object.assign(where, { employeeId: query.employeeId });
  } else {
    if (query.storeId) Object.assign(where, { storeId: query.storeId });
    if (query.employeeId) Object.assign(where, { employeeId: query.employeeId });
  }

  const shifts = await Shift.findAll({
    where,
    include: [
      { model: Employee, as: 'employee', attributes: ['id', 'name', 'employeeNo', 'salary', 'storeId'] },
      { model: Store, attributes: ['id', 'name'] }
    ]
  });

  interface Row {
    employeeId: number;
    name: string;
    employeeNo: string;
    storeId: number | null;
    storeName: string;
    hours: number;
    salary: number;
    hourlyRate: number;
    estimatedWage: number;
  }
  const rows = new Map<number, Row & { rawHours: number }>();
  for (const shift of shifts) {
    const employee = shift.get('employee') as { id: number; name: string; employeeNo: string; salary: string | number; storeId: number | null } | undefined;
    if (!employee) continue;
    const store = shift.get('Store') as { id: number; name: string } | undefined;
    const salary = Number(employee.salary);
    const current = rows.get(employee.id) ?? {
      employeeId: employee.id,
      name: employee.name,
      employeeNo: employee.employeeNo,
      storeId: employee.storeId,
      storeName: store?.name ?? '',
      hours: 0,
      rawHours: 0,
      salary,
      hourlyRate: 0,
      estimatedWage: 0
    };
    current.rawHours += durationHours(shift);
    rows.set(employee.id, current);
  }

  const list = [...rows.values()]
    .map((row) => ({
      ...row,
      hours: round2(row.rawHours),
      hourlyRate: round2(row.salary / STANDARD_MONTH_HOURS),
      estimatedWage: round2((row.rawHours * row.salary) / STANDARD_MONTH_HOURS)
    }))
    .sort((a, b) => (a.storeId ?? 0) - (b.storeId ?? 0) || a.employeeId - b.employeeId);

  return {
    month,
    standardHours: STANDARD_MONTH_HOURS,
    list: list.map(({ rawHours: _rawHours, ...row }) => row),
    totals: {
      hours: round2(list.reduce((sum, row) => sum + row.hours, 0)),
      estimatedWage: round2(list.reduce((sum, row) => sum + row.estimatedWage, 0))
    }
  };
}
