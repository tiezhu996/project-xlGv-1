import { Op, Transaction, UniqueConstraintError, type WhereOptions } from 'sequelize';
import { sequelize } from '../config/database.js';
import { ShiftSwapStatus, UserRole, type ShiftSwapStatusValue } from '../constants/enums.js';
import { Employee, Shift, ShiftSwapRequest, Store, User } from '../models/index.js';
import { getPagination } from '../utils/pagination.js';
import { recordAudit } from './audit.service.js';
import type { AuthUser } from '../types/request.js';

const ACTIVE_STATUSES: ShiftSwapStatusValue[] = [ShiftSwapStatus.PENDING, ShiftSwapStatus.PEER_CONFIRMED];

const SWAP_INCLUDES = [
  { model: Employee, as: 'requester', attributes: ['id', 'name', 'employeeNo'] },
  { model: Employee, as: 'targetEmployee', attributes: ['id', 'name', 'employeeNo'] },
  { model: Shift, as: 'requesterShift' },
  { model: Shift, as: 'targetShift' },
  { model: Store, as: 'store', attributes: ['id', 'name'] },
  { model: User, as: 'confirmer', attributes: ['id', 'username'] },
  { model: User, as: 'approver', attributes: ['id', 'username'] }
];

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

const pad = (value: number) => String(value).padStart(2, '0');

function todayString(now: Date) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function timeString(now: Date) {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

export function isShiftStarted(shift: { date: string; startTime: string }, now = new Date()) {
  const today = todayString(now);
  if (shift.date > today) return false;
  if (shift.date < today) return true;
  return shift.startTime <= timeString(now);
}

async function findConflict(
  employeeId: number,
  candidate: { date: string; startTime: string; endTime: string },
  excludeShiftIds: number[],
  transaction?: Transaction
) {
  return Shift.findOne({
    where: {
      employeeId,
      date: candidate.date,
      id: { [Op.notIn]: excludeShiftIds },
      startTime: { [Op.lt]: candidate.endTime },
      endTime: { [Op.gt]: candidate.startTime }
    },
    transaction,
    lock: transaction ? Transaction.LOCK.UPDATE : undefined
  });
}

async function assertSwappablePair(requesterId: number, targetEmployeeId: number, requesterShift: Shift, targetShift: Shift, transaction?: Transaction) {
  if (requesterShift.storeId !== targetShift.storeId) throw httpError(400, '仅限同店同事之间换班');
  if (requesterShift.employeeId === targetShift.employeeId) throw httpError(400, '不能与自己交换班次');
  if (isShiftStarted(requesterShift) || isShiftStarted(targetShift)) throw httpError(400, '仅支持未开始的未来班次换班');
  const exclude = [requesterShift.id, targetShift.id];
  if (await findConflict(requesterId, targetShift, exclude, transaction)) throw httpError(409, '交换后发起人将与已有班次冲突');
  if (await findConflict(targetEmployeeId, requesterShift, exclude, transaction)) throw httpError(409, '交换后对方将与已有班次冲突');
}

export async function createSwapRequest(user: AuthUser | undefined, payload: Record<string, unknown>, ip = 'unknown') {
  if (!user?.employeeId) throw httpError(403, '当前账号未关联员工档案，无法发起换班');
  const requesterShiftId = Number(payload.requesterShiftId);
  const targetShiftId = Number(payload.targetShiftId);
  if (!Number.isInteger(requesterShiftId) || !Number.isInteger(targetShiftId)) throw httpError(400, '班次参数不合法');
  if (requesterShiftId === targetShiftId) throw httpError(400, '不能选择同一班次进行换班');

  const [requesterShift, targetShift] = await Promise.all([Shift.findByPk(requesterShiftId), Shift.findByPk(targetShiftId)]);
  if (!requesterShift || !targetShift) throw httpError(404, '班次不存在');
  if (requesterShift.employeeId !== user.employeeId) throw httpError(403, '仅能发起本人班次的换班申请');
  await assertSwappablePair(user.employeeId, targetShift.employeeId, requesterShift, targetShift);

  const requestKey = `swap:${user.employeeId}:${requesterShiftId}:${targetShiftId}`;
  const existing = await ShiftSwapRequest.findOne({ where: { requestKey } });
  if (existing) return { request: existing, idempotent: true };

  const busy = await ShiftSwapRequest.findOne({
    where: {
      status: { [Op.in]: ACTIVE_STATUSES },
      [Op.or]: [
        { requesterShiftId: { [Op.in]: [requesterShiftId, targetShiftId] } },
        { targetShiftId: { [Op.in]: [requesterShiftId, targetShiftId] } }
      ]
    }
  });
  if (busy) throw httpError(409, '所选班次已存在进行中的换班申请');

  try {
    const request = await ShiftSwapRequest.create({
      requesterId: user.employeeId,
      requesterShiftId,
      targetEmployeeId: targetShift.employeeId,
      targetShiftId,
      storeId: requesterShift.storeId,
      reason: typeof payload.reason === 'string' ? payload.reason.slice(0, 240) : '',
      status: ShiftSwapStatus.PENDING,
      requestKey
    });
    return { request, idempotent: false };
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      const duplicated = await ShiftSwapRequest.findOne({ where: { requestKey } });
      if (duplicated) return { request: duplicated, idempotent: true };
    }
    throw error;
  }
}

export async function peerDecideSwapRequest(user: AuthUser | undefined, id: number, action: 'confirm' | 'reject') {
  const request = await ShiftSwapRequest.findByPk(id);
  if (!request) throw httpError(404, '换班申请不存在');
  if (!user?.employeeId || user.employeeId !== request.targetEmployeeId) throw httpError(403, '仅对方本人可确认或拒绝该申请');
  if (request.status !== ShiftSwapStatus.PENDING) throw httpError(409, '当前状态不可确认或拒绝');

  const confirming = action === 'confirm';
  const [affected] = await ShiftSwapRequest.update(
    {
      status: confirming ? ShiftSwapStatus.PEER_CONFIRMED : ShiftSwapStatus.REJECTED,
      confirmedBy: user.id,
      confirmedAt: new Date(),
      ...(confirming ? {} : { requestKey: `${request.requestKey}:REJECTED:${request.id}` })
    },
    { where: { id: request.id, status: ShiftSwapStatus.PENDING } }
  );
  if (!affected) throw httpError(409, '申请状态已变化，请刷新后重试');
  return ShiftSwapRequest.findByPk(id);
}

export async function approveSwapRequest(user: AuthUser | undefined, id: number, action: 'approve' | 'reject', ip = 'unknown') {
  if (!user || (user.role !== UserRole.OWNER && user.role !== UserRole.MANAGER)) throw httpError(403, '仅本店店长或老板可审批');
  const request = await ShiftSwapRequest.findByPk(id);
  if (!request) throw httpError(404, '换班申请不存在');
  if (user.role === UserRole.MANAGER && user.storeId !== request.storeId) throw httpError(403, '仅本店店长或老板可审批');
  if (request.status !== ShiftSwapStatus.PEER_CONFIRMED) throw httpError(409, '仅对方已确认的申请可审批');

  if (action === 'reject') {
    const [affected] = await ShiftSwapRequest.update(
      {
        status: ShiftSwapStatus.REJECTED,
        approvedBy: user.id,
        approvedAt: new Date(),
        requestKey: `${request.requestKey}:REJECTED:${request.id}`
      },
      { where: { id: request.id, status: ShiftSwapStatus.PEER_CONFIRMED } }
    );
    if (!affected) throw httpError(409, '申请状态已变化，请刷新后重试');
    return ShiftSwapRequest.findByPk(id);
  }

  return sequelize.transaction(async (transaction) => {
    const locked = await ShiftSwapRequest.findByPk(id, { transaction, lock: Transaction.LOCK.UPDATE });
    if (!locked || locked.status !== ShiftSwapStatus.PEER_CONFIRMED) throw httpError(409, '申请状态已变化，请刷新后重试');

    const requesterShift = await Shift.findByPk(locked.requesterShiftId, { transaction, lock: Transaction.LOCK.UPDATE });
    const targetShift = await Shift.findByPk(locked.targetShiftId, { transaction, lock: Transaction.LOCK.UPDATE });
    if (!requesterShift || !targetShift) throw httpError(409, '班次已被删除，无法完成换班');
    if (requesterShift.employeeId !== locked.requesterId || targetShift.employeeId !== locked.targetEmployeeId) {
      throw httpError(409, '班次归属已变化，无法完成换班');
    }
    await assertSwappablePair(locked.requesterId, locked.targetEmployeeId, requesterShift, targetShift, transaction);

    const before = {
      requesterShift: { id: requesterShift.id, employeeId: requesterShift.employeeId },
      targetShift: { id: targetShift.id, employeeId: targetShift.employeeId }
    };
    requesterShift.employeeId = locked.targetEmployeeId;
    targetShift.employeeId = locked.requesterId;
    await requesterShift.save({ transaction });
    await targetShift.save({ transaction });
    await locked.update(
      { status: ShiftSwapStatus.APPROVED, approvedBy: user.id, approvedAt: new Date(), requestKey: `${locked.requestKey}:APPROVED:${locked.id}` },
      { transaction }
    );
    await recordAudit(
      {
        operatorId: user.id,
        action: 'SHIFT_SWAP_APPLIED',
        target: 'shifts',
        oldValue: before,
        newValue: {
          requesterShift: { id: requesterShift.id, employeeId: requesterShift.employeeId },
          targetShift: { id: targetShift.id, employeeId: targetShift.employeeId },
          swapRequestId: locked.id
        },
        ip
      },
      { transaction }
    );
    return locked;
  });
}

export async function withdrawSwapRequest(user: AuthUser | undefined, id: number) {
  const request = await ShiftSwapRequest.findByPk(id);
  if (!request) throw httpError(404, '换班申请不存在');
  if (!user?.employeeId || user.employeeId !== request.requesterId) throw httpError(403, '仅发起人可撤回该申请');
  if (request.status !== ShiftSwapStatus.PENDING) throw httpError(409, '仅待确认的申请可撤回');

  const [affected] = await ShiftSwapRequest.update(
    { status: ShiftSwapStatus.WITHDRAWN, requestKey: `${request.requestKey}:WITHDRAWN:${request.id}` },
    { where: { id: request.id, status: ShiftSwapStatus.PENDING } }
  );
  if (!affected) throw httpError(409, '申请状态已变化，请刷新后重试');
  return ShiftSwapRequest.findByPk(id);
}

export async function listSwapRequests(query: Record<string, unknown>, user?: AuthUser) {
  const { page, pageSize, limit, offset } = getPagination(query);
  const where: WhereOptions = {};
  if (user?.role === UserRole.MANAGER) Object.assign(where, { storeId: user.storeId });
  if (user?.role === UserRole.EMPLOYEE) {
    Object.assign(where, { [Op.or]: [{ requesterId: user.employeeId ?? -1 }, { targetEmployeeId: user.employeeId ?? -1 }] });
  }
  if (user?.role === UserRole.OWNER && query.storeId) Object.assign(where, { storeId: query.storeId });
  if (query.status && Object.values(ShiftSwapStatus).includes(query.status as ShiftSwapStatusValue)) {
    Object.assign(where, { status: query.status });
  }
  const { rows, count } = await ShiftSwapRequest.findAndCountAll({
    where,
    limit,
    offset,
    include: SWAP_INCLUDES,
    order: [['id', 'DESC']]
  });
  return { list: rows, total: count, page, pageSize };
}

export function swapActionsFor(request: ShiftSwapRequest, user?: AuthUser) {
  if (!user) return [] as string[];
  if (request.status === ShiftSwapStatus.PENDING && user.employeeId && user.employeeId === request.targetEmployeeId) {
    return ['confirm', 'reject'];
  }
  if (
    request.status === ShiftSwapStatus.PEER_CONFIRMED &&
    (user.role === UserRole.OWNER || (user.role === UserRole.MANAGER && user.storeId === request.storeId))
  ) {
    return ['approve', 'reject'];
  }
  return [] as string[];
}

export async function listSwapTodos(user?: AuthUser) {
  if (!user) throw httpError(401, '未登录');
  const where: WhereOptions = {};
  if (user.role === UserRole.EMPLOYEE) {
    Object.assign(where, { targetEmployeeId: user.employeeId ?? -1, status: ShiftSwapStatus.PENDING });
  } else if (user.role === UserRole.MANAGER) {
    Object.assign(where, { storeId: user.storeId ?? -1, status: ShiftSwapStatus.PEER_CONFIRMED });
  } else {
    Object.assign(where, { status: { [Op.in]: ACTIVE_STATUSES } });
  }
  const rows = await ShiftSwapRequest.findAll({ where, include: SWAP_INCLUDES, order: [['id', 'ASC']] });
  const list = rows.map((row) => {
    const item = row.toJSON() as ShiftSwapRequest & { actions?: string[] };
    item.actions = swapActionsFor(row, user);
    return item;
  });
  return { list, total: list.length };
}
