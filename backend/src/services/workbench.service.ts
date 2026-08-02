import { Op, type WhereOptions } from 'sequelize';
import { Employee, Shift, ShiftSwapRequest, User, AuditLog } from '../models/index.js';
import { ShiftSwapStatus, UserRole, type ShiftSwapStatusValue } from '../constants/enums.js';
import type { AuthUser } from '../types/request.js';
import { estimateMonthlySalaries, monthRange, type EmployeeWageInput, type WorkShiftInput } from './work-hours.js';

export interface TodoSwapItem {
  id: number;
  status: ShiftSwapStatusValue;
  requesterId: number;
  targetEmployeeId: number;
  storeId: number;
  requesterShiftId: number;
  targetShiftId: number;
  createdAt: string | Date;
  requester?: { name: string; employeeNo: string } | null;
  targetEmployee?: { name: string; employeeNo: string } | null;
  requesterShift?: { date: string; startTime: string; endTime: string; shiftType: string } | null;
  targetShift?: { date: string; startTime: string; endTime: string; shiftType: string } | null;
}

function buildTodoWhere(user: AuthUser): WhereOptions {
  if (user.role === UserRole.EMPLOYEE) {
    return {
      status: ShiftSwapStatus.PENDING,
      targetEmployeeId: user.employeeId
    };
  }
  if (user.role === UserRole.MANAGER) {
    const where: WhereOptions = { status: ShiftSwapStatus.PEER_CONFIRMED };
    if (user.storeId) where.storeId = user.storeId;
    return where;
  }
  return { status: ShiftSwapStatus.PEER_CONFIRMED };
}

export async function getSwapTodos(user: AuthUser): Promise<TodoSwapItem[]> {
  const where = buildTodoWhere(user);
  const records = await ShiftSwapRequest.findAll({
    where,
    order: [['id', 'ASC']],
    include: [
      { model: Employee, as: 'requester', attributes: ['name', 'employeeNo'] },
      { model: Employee, as: 'targetEmployee', attributes: ['name', 'employeeNo'] },
      { model: Shift, as: 'requesterShift', attributes: ['date', 'startTime', 'endTime', 'shiftType'] },
      { model: Shift, as: 'targetShift', attributes: ['date', 'startTime', 'endTime', 'shiftType'] }
    ]
  });
  return records.map((record) => record.toJSON() as unknown as TodoSwapItem);
}

export async function getWorkHoursSummary(
  query: Record<string, unknown>,
  user?: AuthUser
) {
  const { start, end } = monthRange(query.month as string | undefined);
  const shiftWhere: WhereOptions = { date: { [Op.between]: [start, end] } };
  const employeeWhere: WhereOptions = {};

  if (query.storeId) {
    shiftWhere.storeId = Number(query.storeId);
    employeeWhere.storeId = Number(query.storeId);
  } else if (user) {
    if (user.role === UserRole.MANAGER && user.storeId) {
      shiftWhere.storeId = user.storeId;
      employeeWhere.storeId = user.storeId;
    } else if (user.role === UserRole.EMPLOYEE && user.employeeId) {
      shiftWhere.employeeId = user.employeeId;
      employeeWhere.id = user.employeeId;
    }
  }
  if (query.employeeId) {
    shiftWhere.employeeId = Number(query.employeeId);
    employeeWhere.id = Number(query.employeeId);
  }

  const [shifts, employees] = await Promise.all([
    Shift.findAll({ where: shiftWhere, raw: true }) as Promise<WorkShiftInput[]>,
    Employee.findAll({ where: employeeWhere, raw: true }) as Promise<EmployeeWageInput[]>
  ]);

  const salaries = estimateMonthlySalaries(shifts, employees);
  const filtered = query.employeeId
    ? salaries.filter((item) => item.employeeId === Number(query.employeeId))
    : salaries;

  const totalEstimatedPayout = filtered.reduce((sum, item) => sum + item.estimatedSalary, 0);
  const totalHours = filtered.reduce((sum, item) => sum + item.totalHours, 0);

  return {
    month: start.slice(0, 7),
    range: { start, end },
    list: filtered,
    summary: {
      employeeCount: filtered.length,
      totalHours: Math.round(totalHours * 100) / 100,
      totalEstimatedPayout: Math.round(totalEstimatedPayout * 100) / 100
    }
  };
}

const SWAP_ACTION_LABELS: Record<string, string> = {
  CREATE_SWAP_REQUEST: '发起换班',
  CONFIRM_SWAP_REQUEST: '对方确认',
  REJECT_SWAP_REQUEST: '对方拒绝',
  APPROVE_SWAP_REQUEST: '审批通过',
  REJECT_SWAP_REQUEST_BY_APPROVER: '审批驳回',
  WITHDRAW_SWAP_REQUEST: '发起人撤回'
};

export interface TimelineEvent {
  action: string;
  label: string;
  operator: { id: number; username: string } | null;
  timestamp: string | Date;
  note: string | null;
}

export async function getSwapTimeline(swapId: number, user: AuthUser): Promise<TimelineEvent[]> {
  const swap = await ShiftSwapRequest.findByPk(swapId);
  if (!swap) throw Object.assign(new Error('换班申请不存在'), { status: 404 });

  if (user.role === UserRole.EMPLOYEE && user.employeeId !== swap.requesterId && user.employeeId !== swap.targetEmployeeId) {
    throw Object.assign(new Error('无权查看该换班记录'), { status: 403 });
  }
  if (user.role === UserRole.MANAGER && user.storeId && swap.storeId !== user.storeId) {
    throw Object.assign(new Error('无权查看该换班记录'), { status: 403 });
  }

  const logs = await AuditLog.findAll({
    where: { target: `shift_swap_requests:${swapId}` },
    order: [['id', 'ASC']]
  });

  const operatorIds = [...new Set(logs.map((log) => log.operatorId).filter((id): id is number => id !== null))];
  const operators = operatorIds.length
    ? await User.findAll({ where: { id: operatorIds }, attributes: ['id', 'username'] })
    : [];
  const operatorMap = new Map(operators.map((user) => [user.id, user.username]));

  return logs.map((log) => {
    const payload = (log.newValue ? JSON.parse(log.newValue as string) : {}) as { reason?: string };
    return {
      action: log.action,
      label: SWAP_ACTION_LABELS[log.action] ?? log.action,
      operator: log.operatorId
        ? { id: log.operatorId, username: operatorMap.get(log.operatorId) ?? `用户${log.operatorId}` }
        : null,
      timestamp: log.timestamp,
      note: payload.reason ?? null
    };
  });
}
