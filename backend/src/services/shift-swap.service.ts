import { Op, type WhereOptions, Transaction } from 'sequelize';
import { Shift, Employee, ShiftSwapRequest, User } from '../models/index.js';
import { ShiftSwapStatus, UserRole, type ShiftSwapStatusValue } from '../constants/enums.js';
import { getPagination } from '../utils/pagination.js';
import { recordAudit } from './audit.service.js';
import { sequelize } from '../config/database.js';
import type { AuthUser } from '../types/request.js';

const SWAP_INCLUDE = [
  { model: Employee, as: 'requester', attributes: ['id', 'name', 'employeeNo'] },
  { model: Employee, as: 'targetEmployee', attributes: ['id', 'name', 'employeeNo'] },
  { model: Shift, as: 'requesterShift' },
  { model: Shift, as: 'targetShift' },
  { model: User, as: 'confirmer', attributes: ['id', 'username'] },
  { model: User, as: 'rejecter', attributes: ['id', 'username'] },
  { model: User, as: 'withdrawer', attributes: ['id', 'username'] },
  { model: User, as: 'approver', attributes: ['id', 'username'] }
] as const;

const TERMINAL_STATUSES: ReadonlySet<ShiftSwapStatusValue> = new Set([
  ShiftSwapStatus.APPROVED,
  ShiftSwapStatus.REJECTED,
  ShiftSwapStatus.WITHDRAWN
]);

const ACTIVE_STATUSES: ReadonlySet<ShiftSwapStatusValue> = new Set([
  ShiftSwapStatus.PENDING,
  ShiftSwapStatus.PEER_CONFIRMED
]);

export function isTerminalStatus(status: ShiftSwapStatusValue): boolean {
  return TERMINAL_STATUSES.has(status);
}

export type SwapAction = 'confirm' | 'reject' | 'withdraw' | 'approve';

export function canPerformAction(
  status: ShiftSwapStatusValue,
  action: SwapAction,
  role: string,
  userId: number | null,
  requesterId: number,
  targetEmployeeId: number
): boolean {
  if (isTerminalStatus(status)) return false;
  switch (action) {
    case 'confirm':
    case 'reject':
      return status === ShiftSwapStatus.PENDING && userId === targetEmployeeId;
    case 'withdraw':
      return status === ShiftSwapStatus.PENDING && userId === requesterId;
    case 'approve':
      return status === ShiftSwapStatus.PEER_CONFIRMED && (role === UserRole.OWNER || role === UserRole.MANAGER);
    default:
      return false;
  }
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function nowTimeStr(): string {
  return new Date().toTimeString().slice(0, 8);
}

export function isShiftFuture(shift: { date: string; startTime: string }): boolean {
  const today = todayStr();
  if (shift.date > today) return true;
  if (shift.date < today) return false;
  return shift.startTime > nowTimeStr();
}

export function shiftsOverlap(
  a: { date: string; startTime: string; endTime: string },
  b: { date: string; startTime: string; endTime: string }
): boolean {
  if (a.date !== b.date) return false;
  return a.startTime < b.endTime && a.endTime > b.startTime;
}

async function findConflictingShift(
  employeeId: number,
  incomingShift: { date: string; startTime: string; endTime: string },
  excludeShiftId: number,
  transaction?: Transaction
): Promise<Shift | null> {
  const shifts = await Shift.findAll({
    where: {
      employeeId,
      date: incomingShift.date,
      id: { [Op.ne]: excludeShiftId }
    },
    transaction
  });
  return shifts.find((s) => shiftsOverlap(incomingShift, s)) ?? null;
}

async function loadSwapRequestOrThrow(id: number) {
  const swap = await ShiftSwapRequest.findByPk(id, { include: SWAP_INCLUDE as never });
  if (!swap) throw Object.assign(new Error('换班申请不存在'), { status: 404 });
  return swap;
}

function ensureNotTerminal(status: ShiftSwapStatusValue) {
  if (TERMINAL_STATUSES.has(status)) {
    throw Object.assign(new Error('该申请已处于终态，不可修改'), { status: 409 });
  }
}

export async function listSwapRequests(query: Record<string, unknown>, user: AuthUser) {
  const { page, pageSize, limit, offset } = getPagination(query);
  const where: WhereOptions = {};

  if (user.role === UserRole.EMPLOYEE && user.employeeId) {
    where[Op.or as keyof WhereOptions] = [
      { requesterId: user.employeeId },
      { targetEmployeeId: user.employeeId }
    ];
  } else if (user.role === UserRole.MANAGER && user.storeId) {
    const employees = await Employee.findAll({ where: { storeId: user.storeId }, attributes: ['id'] });
    const empIds = employees.map((e) => e.id);
    where[Op.or as keyof WhereOptions] = [
      { requesterId: { [Op.in]: empIds } },
      { targetEmployeeId: { [Op.in]: empIds } }
    ];
  }

  if (query.status) where.status = query.status;

  const { rows, count } = await ShiftSwapRequest.findAndCountAll({
    where,
    limit,
    offset,
    include: SWAP_INCLUDE as never,
    order: [['createdAt', 'DESC']]
  });
  return { list: rows, total: count, page, pageSize };
}

export async function createSwapRequest(
  payload: { requesterShiftId: number; targetShiftId: number },
  user: AuthUser,
  ip: string
) {
  if (!user.employeeId) {
    throw Object.assign(new Error('当前用户未关联员工信息'), { status: 403 });
  }

  const requesterShift = await Shift.findByPk(payload.requesterShiftId);
  if (!requesterShift) throw Object.assign(new Error('本人班次不存在'), { status: 404 });
  if (requesterShift.employeeId !== user.employeeId) {
    throw Object.assign(new Error('只能提交本人的班次进行换班'), { status: 403 });
  }
  if (!isShiftFuture(requesterShift)) {
    throw Object.assign(new Error('只能申请未来未开始的班次'), { status: 400 });
  }

  const targetShift = await Shift.findByPk(payload.targetShiftId);
  if (!targetShift) throw Object.assign(new Error('对方班次不存在'), { status: 404 });
  if (targetShift.employeeId === user.employeeId) {
    throw Object.assign(new Error('不能与自己交换班次'), { status: 400 });
  }
  if (!isShiftFuture(targetShift)) {
    throw Object.assign(new Error('对方班次必须是未来未开始的班次'), { status: 400 });
  }
  if (targetShift.storeId !== requesterShift.storeId) {
    throw Object.assign(new Error('只能与同店同事交换班次'), { status: 400 });
  }

  const targetEmployee = await Employee.findByPk(targetShift.employeeId);
  if (!targetEmployee || targetEmployee.storeId !== requesterShift.storeId) {
    throw Object.assign(new Error('对方不是同店同事'), { status: 400 });
  }

  const existing = await ShiftSwapRequest.findOne({
    where: {
      requesterShiftId: payload.requesterShiftId,
      targetShiftId: payload.targetShiftId,
      status: { [Op.in]: Array.from(ACTIVE_STATUSES) }
    }
  });
  if (existing) {
    return existing;
  }

  const reverseExisting = await ShiftSwapRequest.findOne({
    where: {
      requesterShiftId: payload.targetShiftId,
      targetShiftId: payload.requesterShiftId,
      status: { [Op.in]: Array.from(ACTIVE_STATUSES) }
    }
  });
  if (reverseExisting) {
    return reverseExisting;
  }

  const conflictForRequester = await findConflictingShift(
    targetShift.employeeId,
    requesterShift,
    payload.requesterShiftId
  );
  if (conflictForRequester) {
    throw Object.assign(new Error('对方接收该班次后会与已有班次时间冲突'), { status: 409 });
  }

  const conflictForTarget = await findConflictingShift(
    user.employeeId,
    targetShift,
    payload.targetShiftId
  );
  if (conflictForTarget) {
    throw Object.assign(new Error('您接收该班次后会与已有班次时间冲突'), { status: 409 });
  }

  const swap = await ShiftSwapRequest.create({
    requesterId: user.employeeId,
    requesterShiftId: payload.requesterShiftId,
    targetEmployeeId: targetShift.employeeId,
    targetShiftId: payload.targetShiftId,
    status: ShiftSwapStatus.PENDING
  });

  await recordAudit({
    operatorId: user.id,
    action: 'CREATE_SWAP_REQUEST',
    target: `shift_swap_requests:${swap.id}`,
    newValue: swap.toJSON(),
    ip
  });

  return swap.reload({ include: SWAP_INCLUDE as never });
}

export async function confirmSwapRequest(
  id: number,
  body: { note?: string },
  user: AuthUser,
  ip: string
) {
  const swap = await loadSwapRequestOrThrow(id);
  ensureNotTerminal(swap.status);

  if (swap.status !== ShiftSwapStatus.PENDING) {
    throw Object.assign(new Error('当前状态不可确认，仅待确认申请可被确认'), { status: 409 });
  }
  if (swap.targetEmployeeId !== user.employeeId) {
    throw Object.assign(new Error('只有被申请人可以确认'), { status: 403 });
  }

  if (!swap.requesterShift || !swap.targetShift) {
    throw Object.assign(new Error('班次信息缺失'), { status: 500 });
  }
  if (!isShiftFuture(swap.requesterShift) || !isShiftFuture(swap.targetShift)) {
    throw Object.assign(new Error('班次已开始或已过，无法确认换班'), { status: 409 });
  }

  const oldStatus = swap.status;
  swap.status = ShiftSwapStatus.PEER_CONFIRMED;
  swap.confirmedBy = user.id;
  swap.confirmedAt = new Date();
  swap.confirmNote = body.note ?? null;
  await swap.save();

  await recordAudit({
    operatorId: user.id,
    action: 'CONFIRM_SWAP_REQUEST',
    target: `shift_swap_requests:${swap.id}`,
    oldValue: { status: oldStatus },
    newValue: { status: swap.status, note: swap.confirmNote },
    ip
  });

  return swap.reload({ include: SWAP_INCLUDE as never });
}

export async function rejectSwapRequest(
  id: number,
  body: { rejectReason?: string },
  user: AuthUser,
  ip: string
) {
  const swap = await loadSwapRequestOrThrow(id);
  ensureNotTerminal(swap.status);

  if (swap.status !== ShiftSwapStatus.PENDING) {
    throw Object.assign(new Error('当前状态不可拒绝，仅待确认申请可被拒绝'), { status: 409 });
  }
  if (swap.targetEmployeeId !== user.employeeId) {
    throw Object.assign(new Error('只有被申请人可以拒绝'), { status: 403 });
  }

  const oldStatus = swap.status;
  swap.status = ShiftSwapStatus.REJECTED;
  swap.rejectReason = body.rejectReason ?? null;
  swap.rejectedBy = user.id;
  swap.rejectedAt = new Date();
  await swap.save();

  await recordAudit({
    operatorId: user.id,
    action: 'REJECT_SWAP_REQUEST',
    target: `shift_swap_requests:${swap.id}`,
    oldValue: { status: oldStatus },
    newValue: { status: swap.status, rejectReason: swap.rejectReason },
    ip
  });

  return swap.reload({ include: SWAP_INCLUDE as never });
}

export async function withdrawSwapRequest(id: number, user: AuthUser, ip: string) {
  const swap = await loadSwapRequestOrThrow(id);
  ensureNotTerminal(swap.status);

  if (swap.status !== ShiftSwapStatus.PENDING) {
    throw Object.assign(new Error('仅待确认申请可撤回，对方确认后不可撤回'), { status: 409 });
  }
  if (swap.requesterId !== user.employeeId) {
    throw Object.assign(new Error('只有申请人可以撤回'), { status: 403 });
  }

  const oldStatus = swap.status;
  swap.status = ShiftSwapStatus.WITHDRAWN;
  swap.withdrawnBy = user.id;
  swap.withdrawnAt = new Date();
  await swap.save();

  await recordAudit({
    operatorId: user.id,
    action: 'WITHDRAW_SWAP_REQUEST',
    target: `shift_swap_requests:${swap.id}`,
    oldValue: { status: oldStatus },
    newValue: { status: swap.status },
    ip
  });

  return swap.reload({ include: SWAP_INCLUDE as never });
}

export async function approveSwapRequest(
  id: number,
  body: { note?: string },
  user: AuthUser,
  ip: string
) {
  if (user.role !== UserRole.OWNER && user.role !== UserRole.MANAGER) {
    throw Object.assign(new Error('只有店长或老板可以审批换班申请'), { status: 403 });
  }

  const swap = await loadSwapRequestOrThrow(id);
  ensureNotTerminal(swap.status);

  if (swap.status !== ShiftSwapStatus.PEER_CONFIRMED) {
    throw Object.assign(new Error('仅对方已确认的申请可审批'), { status: 409 });
  }

  if (user.role === UserRole.MANAGER) {
    if (swap.requesterShift?.storeId !== user.storeId) {
      throw Object.assign(new Error('只能审批本店的换班申请'), { status: 403 });
    }
  }

  if (!swap.requesterShift || !swap.targetShift) {
    throw Object.assign(new Error('班次信息缺失'), { status: 500 });
  }

  const requesterShift = swap.requesterShift;
  const targetShift = swap.targetShift;

  if (!isShiftFuture(requesterShift) || !isShiftFuture(targetShift)) {
    throw Object.assign(new Error('班次已开始或已过，无法审批换班'), { status: 409 });
  }

  const approveNote = body.note ?? null;

  await sequelize.transaction(async (t: Transaction) => {
    const lockedRequesterShift = await Shift.findByPk(requesterShift.id, {
      transaction: t,
      lock: Transaction.LOCK.UPDATE
    });
    const lockedTargetShift = await Shift.findByPk(targetShift.id, {
      transaction: t,
      lock: Transaction.LOCK.UPDATE
    });
    if (!lockedRequesterShift || !lockedTargetShift) {
      throw Object.assign(new Error('班次不存在，无法完成换班'), { status: 409 });
    }

    const conflictForTarget = await findConflictingShift(
      lockedTargetShift.employeeId,
      lockedRequesterShift,
      lockedRequesterShift.id,
      t
    );
    if (conflictForTarget) {
      throw Object.assign(new Error('审批复核：对方接收该班次后存在时间冲突'), { status: 409 });
    }

    const conflictForRequester = await findConflictingShift(
      lockedRequesterShift.employeeId,
      lockedTargetShift,
      lockedTargetShift.id,
      t
    );
    if (conflictForRequester) {
      throw Object.assign(new Error('审批复核：申请人接收该班次后存在时间冲突'), { status: 409 });
    }

    if (lockedRequesterShift.employeeId !== swap.requesterId) {
      throw Object.assign(new Error('审批复核：申请人班次归属已变更'), { status: 409 });
    }
    if (lockedTargetShift.employeeId !== swap.targetEmployeeId) {
      throw Object.assign(new Error('审批复核：对方班次归属已变更'), { status: 409 });
    }

    const originalRequesterEmpId = lockedRequesterShift.employeeId;
    const originalTargetEmpId = lockedTargetShift.employeeId;

    await lockedRequesterShift.update({ employeeId: originalTargetEmpId }, { transaction: t });
    await lockedTargetShift.update({ employeeId: originalRequesterEmpId }, { transaction: t });

    const oldStatus = swap.status;
    swap.status = ShiftSwapStatus.APPROVED;
    swap.approvedBy = user.id;
    swap.approvedAt = new Date();
    swap.approveNote = approveNote;
    await swap.save({ transaction: t });

    await recordAudit({
      operatorId: user.id,
      action: 'APPROVE_SWAP_REQUEST',
      target: `shift_swap_requests:${swap.id}`,
      oldValue: {
        status: oldStatus,
        requesterShift: { id: lockedRequesterShift.id, employeeId: originalRequesterEmpId },
        targetShift: { id: lockedTargetShift.id, employeeId: originalTargetEmpId }
      },
      newValue: {
        status: swap.status,
        requesterShift: { id: lockedRequesterShift.id, employeeId: originalTargetEmpId },
        targetShift: { id: lockedTargetShift.id, employeeId: originalRequesterEmpId },
        note: approveNote
      },
      ip
    });
  });

  return swap.reload({ include: SWAP_INCLUDE as never });
}
