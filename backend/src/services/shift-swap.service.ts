import { Op, Transaction as SequelizeTransaction, type WhereOptions } from 'sequelize';
import { sequelize } from '../config/database.js';
import { Shift, Employee, Store, ShiftSwapRequest, User } from '../models/index.js';
import { getPagination } from '../utils/pagination.js';
import { recordAudit } from './audit.service.js';
import { ShiftSwapStatus, UserRole } from '../constants/enums.js';
import { detectSwapConflicts, isFutureUnstarted, isTerminal, nextStatus, type ShiftLike } from './shift-swap.rules.js';
import type { AuthUser } from '../types/request.js';

const httpError = (message: string, status: number) => Object.assign(new Error(message), { status });

const swapInclude = [
  { model: Employee, as: 'requester' },
  { model: Employee, as: 'target' },
  { model: Shift, as: 'requesterShift' },
  { model: Shift, as: 'targetShift' },
  { model: Store },
  { model: User, as: 'approver', include: [Employee] }
];

function toShiftLike(shift: Shift): ShiftLike {
  return {
    id: shift.id,
    employeeId: shift.employeeId,
    storeId: shift.storeId,
    date: shift.date,
    startTime: shift.startTime,
    endTime: shift.endTime
  };
}

/** 数据范围：OWNER 全部；MANAGER 限本店；EMPLOYEE 仅与本人相关的申请 */
function swapScope(user?: AuthUser): WhereOptions {
  if (!user || user.role === UserRole.OWNER) return {};
  if (user.role === UserRole.MANAGER && user.storeId) return { storeId: user.storeId };
  if (user.role === UserRole.EMPLOYEE && user.employeeId) {
    return { [Op.or]: [{ requesterEmployeeId: user.employeeId }, { targetEmployeeId: user.employeeId }] };
  }
  return { id: -1 };
}

export async function listSwapRequests(query: Record<string, unknown>, user?: AuthUser) {
  const { page, pageSize, limit, offset } = getPagination(query);
  const where: WhereOptions = { ...swapScope(user) };
  if (query.status) Object.assign(where, { status: query.status });
  const { rows, count } = await ShiftSwapRequest.findAndCountAll({
    where,
    limit,
    offset,
    include: swapInclude,
    order: [['createdAt', 'DESC']]
  });
  return { list: rows, total: count, page, pageSize };
}

/**
 * 按角色返回换班待办：
 * - EMPLOYEE：待自己确认（PENDING 且 target 是本人）
 * - MANAGER：本店待审批（PEER_CONFIRMED 且同店）
 * - OWNER：全部待办（PENDING + PEER_CONFIRMED）
 * 不改变状态流转与角色边界，仅做展示层聚合。
 */
export async function listSwapTodos(user?: AuthUser) {
  if (!user) return { role: null, list: [], total: 0 };
  const where: WhereOptions = {};
  if (user.role === UserRole.EMPLOYEE) {
    if (!user.employeeId) return { role: user.role, list: [], total: 0 };
    Object.assign(where, { status: ShiftSwapStatus.PENDING, targetEmployeeId: user.employeeId });
  } else if (user.role === UserRole.MANAGER) {
    if (!user.storeId) return { role: user.role, list: [], total: 0 };
    Object.assign(where, { status: ShiftSwapStatus.PEER_CONFIRMED, storeId: user.storeId });
  } else {
    // OWNER：全部进行中的待办
    Object.assign(where, { status: { [Op.in]: [ShiftSwapStatus.PENDING, ShiftSwapStatus.PEER_CONFIRMED] } });
  }
  const rows = await ShiftSwapRequest.findAll({ where, include: swapInclude, order: [['createdAt', 'DESC']] });
  return { role: user.role, list: rows, total: rows.length };
}

/**
 * 发起换班申请：仅限本人未来未开始班次与同店同事班次交换，且交换后双方不冲突。
 * 幂等：已存在相同班次对的进行中申请时，直接返回原申请。
 */
export async function createSwapRequest(
  input: { requesterShiftId: number; targetShiftId: number; reason?: string },
  user: AuthUser,
  ip: string
) {
  if (!user.employeeId) throw httpError('当前账号未绑定员工，无法发起换班', 403);
  if (input.requesterShiftId === input.targetShiftId) throw httpError('不能与自己的同一班次交换', 400);

  const [requesterShift, targetShift] = await Promise.all([
    Shift.findByPk(input.requesterShiftId),
    Shift.findByPk(input.targetShiftId)
  ]);
  if (!requesterShift) throw httpError('本人班次不存在', 404);
  if (!targetShift) throw httpError('对方班次不存在', 404);

  if (requesterShift.employeeId !== user.employeeId) throw httpError('只能用本人的班次发起换班', 403);
  if (targetShift.employeeId === user.employeeId) throw httpError('不能与自己的班次交换', 400);
  if (requesterShift.storeId !== targetShift.storeId) throw httpError('只能与同店同事交换班次', 400);

  const now = new Date();
  if (!isFutureUnstarted(toShiftLike(requesterShift), now)) throw httpError('本人班次已开始或已过期，不能换班', 400);
  if (!isFutureUnstarted(toShiftLike(targetShift), now)) throw httpError('对方班次已开始或已过期，不能换班', 400);

  // 交换后冲突检测
  const others = await Shift.findAll({
    where: { employeeId: { [Op.in]: [requesterShift.employeeId, targetShift.employeeId] } }
  });
  const conflicts = detectSwapConflicts(
    toShiftLike(requesterShift),
    toShiftLike(targetShift),
    others.map(toShiftLike)
  );
  if (conflicts.length) throw httpError(`交换后存在班次冲突：${conflicts.join('；')}`, 409);

  // 幂等：同一对班次已有进行中的申请则直接返回
  const existing = await ShiftSwapRequest.findOne({
    where: {
      requesterShiftId: input.requesterShiftId,
      targetShiftId: input.targetShiftId,
      status: { [Op.in]: [ShiftSwapStatus.PENDING, ShiftSwapStatus.PEER_CONFIRMED] }
    },
    include: swapInclude
  });
  if (existing) return existing;

  const record = await ShiftSwapRequest.create({
    requesterEmployeeId: requesterShift.employeeId,
    requesterShiftId: requesterShift.id,
    targetEmployeeId: targetShift.employeeId,
    targetShiftId: targetShift.id,
    storeId: requesterShift.storeId,
    status: ShiftSwapStatus.PENDING,
    reason: input.reason ?? null,
    decisionRemark: null
  });

  await recordAudit({
    operatorId: user.id,
    action: 'CREATE_SHIFT_SWAP',
    target: `shift_swap_requests:${record.id}`,
    newValue: { requesterShiftId: record.requesterShiftId, targetShiftId: record.targetShiftId, status: record.status },
    ip
  });

  return ShiftSwapRequest.findByPk(record.id, { include: swapInclude });
}

async function loadForMutation(id: number) {
  const record = await ShiftSwapRequest.findByPk(id);
  if (!record) throw httpError('换班申请不存在', 404);
  if (isTerminal(record.status)) throw httpError('该申请已处于终态，不能再变更', 409);
  return record;
}

/** 对方确认：仅目标员工可操作，PENDING → PEER_CONFIRMED */
export async function confirmSwapRequest(id: number, user: AuthUser, ip: string) {
  const record = await loadForMutation(id);
  if (record.targetEmployeeId !== user.employeeId) throw httpError('只有换班对象本人可以确认', 403);
  const before = record.status;
  record.status = nextStatus('CONFIRM', record.status);
  record.peerDecisionAt = new Date();
  await record.save();
  await recordAudit({
    operatorId: user.id,
    action: 'CONFIRM_SHIFT_SWAP',
    target: `shift_swap_requests:${record.id}`,
    oldValue: { status: before },
    newValue: { status: record.status },
    ip
  });
  return ShiftSwapRequest.findByPk(record.id, { include: swapInclude });
}

/** 拒绝：目标员工（PENDING）或审批人（PEER_CONFIRMED）可操作 → REJECTED */
export async function rejectSwapRequest(id: number, user: AuthUser, ip: string, remark?: string) {
  const record = await loadForMutation(id);
  const before = record.status;
  if (record.status === ShiftSwapStatus.PENDING) {
    if (record.targetEmployeeId !== user.employeeId) throw httpError('只有换班对象本人可以拒绝', 403);
    record.status = nextStatus('REJECT_BY_PEER', record.status);
    record.peerDecisionAt = new Date();
  } else {
    // PEER_CONFIRMED：需审批权限
    assertApprover(record.storeId, user);
    record.status = nextStatus('REJECT_BY_APPROVER', record.status);
    record.approverUserId = user.id;
    record.approvedAt = new Date();
  }
  record.decisionRemark = remark ?? null;
  await record.save();
  await recordAudit({
    operatorId: user.id,
    action: 'REJECT_SHIFT_SWAP',
    target: `shift_swap_requests:${record.id}`,
    oldValue: { status: before },
    newValue: { status: record.status, remark: remark ?? null },
    ip
  });
  return ShiftSwapRequest.findByPk(record.id, { include: swapInclude });
}

/** 撤回：仅发起人可操作，且仅限 PENDING（待确认）→ WITHDRAWN */
export async function withdrawSwapRequest(id: number, user: AuthUser, ip: string) {
  const record = await loadForMutation(id);
  if (record.requesterEmployeeId !== user.employeeId) throw httpError('只有发起人可以撤回', 403);
  const before = record.status;
  record.status = nextStatus('WITHDRAW', record.status); // 仅允许从 PENDING 撤回
  await record.save();
  await recordAudit({
    operatorId: user.id,
    action: 'WITHDRAW_SHIFT_SWAP',
    target: `shift_swap_requests:${record.id}`,
    oldValue: { status: before },
    newValue: { status: record.status },
    ip
  });
  return ShiftSwapRequest.findByPk(record.id, { include: swapInclude });
}

/** 审批人校验：本店店长或老板 */
function assertApprover(storeId: number, user: AuthUser) {
  if (user.role === UserRole.OWNER) return;
  if (user.role === UserRole.MANAGER && user.storeId === storeId) return;
  throw httpError('只有本店店长或老板可以审批', 403);
}

/**
 * 审批通过：本店店长或老板，PEER_CONFIRMED → APPROVED。
 * 事务内复核（状态、班次归属、未来未开始、交换后冲突）并原子互换两班次的员工归属。
 */
export async function approveSwapRequest(id: number, user: AuthUser, ip: string, remark?: string) {
  return sequelize.transaction(
    { isolationLevel: SequelizeTransaction.ISOLATION_LEVELS.SERIALIZABLE },
    async (tx) => {
      const record = await ShiftSwapRequest.findByPk(id, {
        lock: tx.LOCK.UPDATE,
        transaction: tx
      });
      if (!record) throw httpError('换班申请不存在', 404);
      if (isTerminal(record.status)) throw httpError('该申请已处于终态，不能再审批', 409);
      assertApprover(record.storeId, user);

      // 复核状态流转
      const before = record.status;
      const targetStatus = nextStatus('APPROVE', record.status);

      // 锁定并复核两个班次
      const [requesterShift, targetShift] = await Promise.all([
        Shift.findByPk(record.requesterShiftId, { lock: tx.LOCK.UPDATE, transaction: tx }),
        Shift.findByPk(record.targetShiftId, { lock: tx.LOCK.UPDATE, transaction: tx })
      ]);
      if (!requesterShift || !targetShift) throw httpError('关联班次已不存在，无法审批', 409);

      // 复核归属未被其他操作改变
      if (requesterShift.employeeId !== record.requesterEmployeeId || targetShift.employeeId !== record.targetEmployeeId) {
        throw httpError('班次归属已变更，请重新发起换班', 409);
      }
      if (requesterShift.storeId !== targetShift.storeId) throw httpError('班次已不在同一门店，无法审批', 409);

      const now = new Date();
      if (!isFutureUnstarted(toShiftLike(requesterShift), now) || !isFutureUnstarted(toShiftLike(targetShift), now)) {
        throw httpError('存在已开始的班次，无法审批换班', 409);
      }

      // 事务内重新做交换后冲突复核
      const others = await Shift.findAll({
        where: { employeeId: { [Op.in]: [requesterShift.employeeId, targetShift.employeeId] } },
        transaction: tx,
        lock: tx.LOCK.UPDATE
      });
      const conflicts = detectSwapConflicts(
        toShiftLike(requesterShift),
        toShiftLike(targetShift),
        others.map(toShiftLike)
      );
      if (conflicts.length) throw httpError(`交换后存在班次冲突：${conflicts.join('；')}`, 409);

      // 原子互换员工归属
      const requesterEmployeeId = requesterShift.employeeId;
      const targetEmployeeId = targetShift.employeeId;
      await requesterShift.update({ employeeId: targetEmployeeId }, { transaction: tx });
      await targetShift.update({ employeeId: requesterEmployeeId }, { transaction: tx });

      record.status = targetStatus;
      record.approverUserId = user.id;
      record.approvedAt = now;
      record.decisionRemark = remark ?? null;
      await record.save({ transaction: tx });

      await recordAudit({
        operatorId: user.id,
        action: 'APPROVE_SHIFT_SWAP',
        target: `shift_swap_requests:${record.id}`,
        oldValue: {
          status: before,
          requesterShift: { id: requesterShift.id, employeeId: requesterEmployeeId },
          targetShift: { id: targetShift.id, employeeId: targetEmployeeId }
        },
        newValue: {
          status: record.status,
          requesterShift: { id: requesterShift.id, employeeId: targetEmployeeId },
          targetShift: { id: targetShift.id, employeeId: requesterEmployeeId }
        },
        ip
      });

      return ShiftSwapRequest.findByPk(record.id, { include: swapInclude, transaction: tx });
    }
  );
}
