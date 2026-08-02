import { Op, type WhereOptions } from 'sequelize';
import { Shift, Employee, ShiftSwapRequest, User } from '../models/index.js';
import { ShiftSwapStatus, ShiftType, UserRole } from '../constants/enums.js';
import type { AuthUser } from '../types/request.js';

export const STANDARD_MONTHLY_HOURS = 174;

export function calculateShiftDuration(
  startTime: string,
  endTime: string,
  shiftType: string
): number {
  if (shiftType === ShiftType.REST) return 0;
  const [startH, startM] = startTime.split(':').map(Number);
  const [endH, endM] = endTime.split(':').map(Number);
  let startMinutes = startH * 60 + startM;
  let endMinutes = endH * 60 + endM;
  if (endMinutes <= startMinutes) endMinutes += 24 * 60;
  const hours = (endMinutes - startMinutes) / 60;
  return Math.round(hours * 100) / 100;
}

export function getMonthDateRange(month: string): { startDate: string; endDate: string } {
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthNum = Number(monthStr);
  const startDate = `${yearStr}-${monthStr}-01`;
  const lastDay = new Date(year, monthNum, 0).getDate();
  const endDate = `${yearStr}-${monthStr}-${String(lastDay).padStart(2, '0')}`;
  return { startDate, endDate };
}

export function calculateHourlyWage(monthlySalary: number, standardHours: number = STANDARD_MONTHLY_HOURS): number {
  if (!standardHours || standardHours <= 0) return 0;
  return Math.round((monthlySalary / standardHours) * 100) / 100;
}

export function estimateMonthlySalary(hourlyWage: number, actualHours: number): number {
  return Math.round(hourlyWage * actualHours * 100) / 100;
}

function buildSwapInclude() {
  return [
    { model: Employee, as: 'requester', attributes: ['id', 'name', 'employeeNo'] },
    { model: Employee, as: 'targetEmployee', attributes: ['id', 'name', 'employeeNo'] },
    { model: Shift, as: 'requesterShift' },
    { model: Shift, as: 'targetShift' },
    { model: User, as: 'confirmer', attributes: ['id', 'username'] },
    { model: User, as: 'approver', attributes: ['id', 'username'] }
  ];
}

export async function getSwapTodos(user: AuthUser) {
  const empty = { pendingConfirmation: [], pendingApproval: [], total: 0 };

  if (user.role === UserRole.EMPLOYEE && user.employeeId) {
    const pendingConfirmation = await ShiftSwapRequest.findAll({
      where: { status: ShiftSwapStatus.PENDING, targetEmployeeId: user.employeeId },
      include: buildSwapInclude() as never,
      order: [['createdAt', 'ASC']]
    });
    return { pendingConfirmation, pendingApproval: [], total: pendingConfirmation.length };
  }

  if (user.role === UserRole.MANAGER && user.storeId) {
    const employees = await Employee.findAll({ where: { storeId: user.storeId }, attributes: ['id'] });
    const empIds = employees.map((e) => e.id);
    if (empIds.length === 0) return empty;
    const pendingApproval = await ShiftSwapRequest.findAll({
      where: {
        status: ShiftSwapStatus.PEER_CONFIRMED,
        [Op.or]: [{ requesterId: { [Op.in]: empIds } }, { targetEmployeeId: { [Op.in]: empIds } }]
      },
      include: buildSwapInclude() as never,
      order: [['createdAt', 'ASC']]
    });
    return { pendingConfirmation: [], pendingApproval, total: pendingApproval.length };
  }

  if (user.role === UserRole.OWNER) {
    const pendingApproval = await ShiftSwapRequest.findAll({
      where: { status: ShiftSwapStatus.PEER_CONFIRMED },
      include: buildSwapInclude() as never,
      order: [['createdAt', 'ASC']]
    });
    return { pendingConfirmation: [], pendingApproval, total: pendingApproval.length };
  }

  return empty;
}

export async function getMonthlyWorkHours(
  query: { month?: string; storeId?: string; employeeId?: string },
  user: AuthUser
) {
  const month = query.month || new Date().toISOString().slice(0, 7);
  const { startDate, endDate } = getMonthDateRange(month);

  const shiftWhere: WhereOptions = {
    date: { [Op.between]: [startDate, endDate] }
  };

  if (user.role === UserRole.EMPLOYEE && user.employeeId) {
    shiftWhere.employeeId = user.employeeId;
  } else if (user.role === UserRole.MANAGER && user.storeId) {
    shiftWhere.storeId = user.storeId;
    if (query.employeeId) shiftWhere.employeeId = Number(query.employeeId);
  } else if (user.role === UserRole.OWNER) {
    if (query.storeId) shiftWhere.storeId = Number(query.storeId);
    if (query.employeeId) shiftWhere.employeeId = Number(query.employeeId);
  }

  const shifts = await Shift.findAll({
    where: shiftWhere,
    include: [{ model: Employee, required: true }],
    order: [['employeeId', 'ASC'], ['date', 'ASC']]
  });

  const employeeMap = new Map<number, { employee: Employee; hours: number; shiftCount: number; restCount: number }>();

  for (const shift of shifts) {
    const emp = shift.employee;
    if (!emp) continue;
    if (!employeeMap.has(emp.id)) {
      employeeMap.set(emp.id, { employee: emp, hours: 0, shiftCount: 0, restCount: 0 });
    }
    const entry = employeeMap.get(emp.id)!;
    const duration = calculateShiftDuration(shift.startTime, shift.endTime, shift.shiftType);
    entry.hours = Math.round((entry.hours + duration) * 100) / 100;
    if (shift.shiftType === ShiftType.REST) {
      entry.restCount++;
    } else {
      entry.shiftCount++;
    }
  }

  const rows = Array.from(employeeMap.values()).map((entry) => {
    const monthlySalary = Number(entry.employee.salary) || 0;
    const hourlyWage = calculateHourlyWage(monthlySalary);
    const estimatedSalary = estimateMonthlySalary(hourlyWage, entry.hours);
    return {
      employeeId: entry.employee.id,
      employeeName: entry.employee.name,
      employeeNo: entry.employee.employeeNo,
      department: entry.employee.department,
      storeId: entry.employee.storeId,
      monthlySalary,
      hourlyWage,
      actualHours: entry.hours,
      shiftCount: entry.shiftCount,
      restCount: entry.restCount,
      estimatedSalary
    };
  });

  rows.sort((a, b) => b.actualHours - a.actualHours);

  const totalHours = Math.round(rows.reduce((sum, r) => sum + r.actualHours, 0) * 100) / 100;
  const totalEstimatedSalary = Math.round(rows.reduce((sum, r) => sum + r.estimatedSalary, 0) * 100) / 100;

  return {
    month,
    standardHours: STANDARD_MONTHLY_HOURS,
    rows,
    summary: {
      employeeCount: rows.length,
      totalHours,
      totalEstimatedSalary
    }
  };
}
