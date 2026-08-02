import { Op, UniqueConstraintError, type Transaction, type WhereOptions } from 'sequelize';
import { sequelize } from '../config/database.js';
import { Employee, Shift, ShiftSwapRequest } from '../models/index.js';
import { ShiftSwapStatus, UserRole, type ShiftSwapStatusValue } from '../constants/enums.js';
import type { AuthUser } from '../types/request.js';
import { recordAudit } from './audit.service.js';
import {
  assertTransition,
  buildIdempotencyKey,
  hasConflict,
  isShiftFuture,
  isTerminal
} from './shift-swap-state.js';
import { getPagination } from '../utils/pagination.js';

function notFound(message: string): Error {
  return Object.assign(new Error(message), { status: 404 });
}

function badRequest(message: string): Error {
  return Object.assign(new Error(message), { status: 400 });
}

function forbidden(message: string): Error {
  return Object.assign(new Error(message), { status: 403 });
}

function conflict(message: string): Error {
  return Object.assign(new Error(message), { status: 409 });
}

function assertSameStore(shiftA: Shift, shiftB: Shift): void {
  if (shiftA.storeId !== shiftB.storeId) {
    throw badRequest('仅限与同店同事交换班次');
  }
}

function assertFutureNotStarted(shift: Shift): void {
  if (!isShiftFuture({ date: shift.date, startTime: shift.startTime })) {
    throw badRequest('只能申请未来未开始的班次');
  }
}

async function assertNoFutureSwapConflict(shift: Shift, transaction: Transaction, excludeSwapId?: number): Promise<void> {
  const activeWhere: WhereOptions = {
    status: { [Op.in]: [ShiftSwapStatus.PENDING, ShiftSwapStatus.PEER_CONFIRMED] }
  };
  if (excludeSwapId) (activeWhere as { id?: unknown }).id = { [Op.ne]: excludeSwapId };
  const existing = await ShiftSwapRequest.findOne({
    where: {
      ...activeWhere,
      [Op.or]: [{ requesterShiftId: shift.id }, { targetShiftId: shift.id }]
    },
    transaction
  });
  if (existing) throw conflict('该班次已存在进行中的换班申请');
}

async function listSwapRequests(query: Record<string, unknown>, user: AuthUser) {
  const { page, pageSize, limit, offset } = getPagination(query);
  const where: WhereOptions = {};

  if (user.role === UserRole.EMPLOYEE) {
    where[Op.or as unknown as string] = [{ requesterId: user.employeeId }, { targetEmployeeId: user.employeeId }];
  } else if (user.role === UserRole.MANAGER) {
    if (user.storeId) where.storeId = user.storeId;
  }

  if (query.status) where.status = query.status as ShiftSwapStatusValue;
  if (query.storeId) where.storeId = query.storeId;

  const { rows, count } = await ShiftSwapRequest.findAndCountAll({
    where,
    limit,
    offset,
    order: [['id', 'DESC']],
    include: [
      { model: Shift, as: 'requesterShift' },
      { model: Shift, as: 'targetShift' },
      { model: Employee, as: 'requester' },
      { model: Employee, as: 'targetEmployee' }
    ]
  });
  return { list: rows, total: count, page, pageSize };
}

async function createSwapRequest(
  input: { requesterShiftId: number; targetShiftId: number },
  user: AuthUser,
  ip: string
) {
  if (!user.employeeId) throw forbidden('当前账号未绑定员工信息');
  if (input.requesterShiftId === input.targetShiftId) {
    throw badRequest('不能与自己的同一班次交换');
  }

  const idempotencyKey = buildIdempotencyKey(user.employeeId, input.requesterShiftId, input.targetShiftId);

  return sequelize.transaction(async (transaction) => {
    const existing = await ShiftSwapRequest.findOne({ where: { idempotencyKey }, transaction });
    if (existing) return existing;

    const pairExisting = await ShiftSwapRequest.findOne({
      where: { requesterShiftId: input.requesterShiftId, targetShiftId: input.targetShiftId },
      transaction
    });
    if (pairExisting) return pairExisting;

    const requesterShift = await Shift.findByPk(input.requesterShiftId, { transaction });
    if (!requesterShift) throw notFound('申请人班次不存在');
    const targetShift = await Shift.findByPk(input.targetShiftId, { transaction });
    if (!targetShift) throw notFound('目标班次不存在');

    if (requesterShift.employeeId !== user.employeeId) {
      throw forbidden('只能用本人的班次发起换班');
    }
    if (targetShift.employeeId === user.employeeId) {
      throw badRequest('不能与自己交换班次');
    }
    assertSameStore(requesterShift, targetShift);
    assertFutureNotStarted(requesterShift);
    assertFutureNotStarted(targetShift);

    const targetEmployee = await Employee.findByPk(targetShift.employeeId, { transaction });
    if (!targetEmployee) throw badRequest('目标班次员工不存在');
    if (targetEmployee.storeId !== requesterShift.storeId) {
      throw badRequest('仅限与同店同事交换班次');
    }

    await assertNoFutureSwapConflict(requesterShift, transaction);
    await assertNoFutureSwapConflict(targetShift, transaction);

    const requesterOtherShifts = await Shift.findAll({
      where: { employeeId: user.employeeId, id: { [Op.ne]: requesterShift.id } },
      transaction
    });
    if (hasConflict(targetShift, requesterOtherShifts)) {
      throw conflict('交换后会与您的其他班次冲突');
    }
    const targetOtherShifts = await Shift.findAll({
      where: { employeeId: targetShift.employeeId, id: { [Op.ne]: targetShift.id } },
      transaction
    });
    if (hasConflict(requesterShift, targetOtherShifts)) {
      throw conflict('交换后会与对方的其他班次冲突');
    }

    let record: ShiftSwapRequest;
    try {
      record = await ShiftSwapRequest.create(
        {
          requesterShiftId: input.requesterShiftId,
          targetShiftId: input.targetShiftId,
          requesterId: user.employeeId,
          targetEmployeeId: targetShift.employeeId,
          storeId: requesterShift.storeId,
          status: ShiftSwapStatus.PENDING,
          idempotencyKey
        },
        { transaction }
      );
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        const existingRecord = await ShiftSwapRequest.findOne({
          where: { idempotencyKey },
          transaction
        });
        if (existingRecord) return existingRecord;
      }
      throw error;
    }

    await recordAudit({
      operatorId: user.id,
      action: 'CREATE_SWAP_REQUEST',
      target: `shift_swap_requests:${record.id}`,
      newValue: { requesterShiftId: input.requesterShiftId, targetShiftId: input.targetShiftId, status: ShiftSwapStatus.PENDING },
      ip
    });

    return record.reload({ transaction });
  });
}

async function respondSwapRequest(
  id: number,
  action: 'CONFIRM' | 'REJECT',
  user: AuthUser,
  ip: string,
  reason?: string
) {
  if (!user.employeeId) throw forbidden('当前账号未绑定员工信息');

  return sequelize.transaction(async (transaction) => {
    const record = await ShiftSwapRequest.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!record) throw notFound('换班申请不存在');

    if (record.targetEmployeeId !== user.employeeId) {
      throw forbidden('只有被申请人可以确认或拒绝');
    }
    const previousStatus = record.status;
    assertTransition(previousStatus, action === 'CONFIRM' ? ShiftSwapStatus.PEER_CONFIRMED : ShiftSwapStatus.REJECTED);

    if (action === 'CONFIRM') {
      const requesterShift = await Shift.findByPk(record.requesterShiftId, { transaction });
      const targetShift = await Shift.findByPk(record.targetShiftId, { transaction });
      if (!requesterShift || !targetShift) throw notFound('关联班次不存在');
      assertFutureNotStarted(requesterShift);
      assertFutureNotStarted(targetShift);

      const requesterOtherShifts = await Shift.findAll({
        where: { employeeId: record.requesterId, id: { [Op.ne]: requesterShift.id } },
        transaction
      });
      if (hasConflict(targetShift, requesterOtherShifts)) {
        throw conflict('确认时发现您的其他班次与目标班次冲突');
      }
      const targetOtherShifts = await Shift.findAll({
        where: { employeeId: record.targetEmployeeId, id: { [Op.ne]: targetShift.id } },
        transaction
      });
      if (hasConflict(requesterShift, targetOtherShifts)) {
        throw conflict('确认时发现对方的其他班次与申请班次冲突');
      }

      record.status = ShiftSwapStatus.PEER_CONFIRMED;
      record.peerConfirmedAt = new Date();
    } else {
      record.status = ShiftSwapStatus.REJECTED;
      record.rejectedAt = new Date();
      record.rejectReason = reason ?? null;
    }

    await record.save({ transaction });
    await recordAudit({
      operatorId: user.id,
      action: action === 'CONFIRM' ? 'CONFIRM_SWAP_REQUEST' : 'REJECT_SWAP_REQUEST',
      target: `shift_swap_requests:${record.id}`,
      oldValue: { status: previousStatus },
      newValue: { status: record.status, reason: record.rejectReason },
      ip
    });

    return record.reload({ transaction });
  });
}

async function approveSwapRequest(id: number, user: AuthUser, ip: string) {
  if (user.role !== UserRole.OWNER && user.role !== UserRole.MANAGER) {
    throw forbidden('只有店长或老板可以审批');
  }

  return sequelize.transaction(async (transaction) => {
    const record = await ShiftSwapRequest.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!record) throw notFound('换班申请不存在');

    if (user.role === UserRole.MANAGER && user.storeId && record.storeId !== user.storeId) {
      throw forbidden('只能审批本店换班申请');
    }

    const previousStatus = record.status;
    assertTransition(previousStatus, ShiftSwapStatus.APPROVED);

    const requesterShift = await Shift.findByPk(record.requesterShiftId, { transaction, lock: transaction.LOCK.UPDATE });
    const targetShift = await Shift.findByPk(record.targetShiftId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!requesterShift || !targetShift) throw notFound('关联班次不存在');

    if (requesterShift.employeeId !== record.requesterId || targetShift.employeeId !== record.targetEmployeeId) {
      throw conflict('班次归属已变更，无法审批');
    }
    assertSameStore(requesterShift, targetShift);
    assertFutureNotStarted(requesterShift);
    assertFutureNotStarted(targetShift);

    const requesterOtherShifts = await Shift.findAll({
      where: { employeeId: record.requesterId, id: { [Op.ne]: requesterShift.id } },
      transaction
    });
    if (hasConflict(targetShift, requesterOtherShifts)) {
      throw conflict('审批复核失败：与申请人其他班次冲突');
    }
    const targetOtherShifts = await Shift.findAll({
      where: { employeeId: record.targetEmployeeId, id: { [Op.ne]: targetShift.id } },
      transaction
    });
    if (hasConflict(requesterShift, targetOtherShifts)) {
      throw conflict('审批复核失败：与被申请人其他班次冲突');
    }

    const previousRequesterEmployeeId = requesterShift.employeeId;
    const previousTargetEmployeeId = targetShift.employeeId;

    requesterShift.employeeId = record.targetEmployeeId;
    targetShift.employeeId = record.requesterId;
    await requesterShift.save({ transaction });
    await targetShift.save({ transaction });

    record.status = ShiftSwapStatus.APPROVED;
    record.approvedAt = new Date();
    record.approverId = user.id;
    await record.save({ transaction });

    await recordAudit({
      operatorId: user.id,
      action: 'APPROVE_SWAP_REQUEST',
      target: `shift_swap_requests:${record.id}`,
      oldValue: {
        status: previousStatus,
        requesterShiftEmployeeId: previousRequesterEmployeeId,
        targetShiftEmployeeId: previousTargetEmployeeId
      },
      newValue: {
        status: ShiftSwapStatus.APPROVED,
        requesterShiftEmployeeId: record.targetEmployeeId,
        targetShiftEmployeeId: record.requesterId
      },
      ip
    });

    return record.reload({ transaction });
  });
}

async function withdrawSwapRequest(id: number, user: AuthUser, ip: string) {
  if (!user.employeeId) throw forbidden('当前账号未绑定员工信息');

  return sequelize.transaction(async (transaction) => {
    const record = await ShiftSwapRequest.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!record) throw notFound('换班申请不存在');

    if (record.requesterId !== user.employeeId) {
      throw forbidden('只有发起人可以撤回');
    }
    if (record.status !== ShiftSwapStatus.PENDING) {
      throw badRequest('只能撤回待对方确认的申请');
    }

    assertTransition(record.status, ShiftSwapStatus.WITHDRAWN);
    record.status = ShiftSwapStatus.WITHDRAWN;
    record.withdrawnAt = new Date();
    await record.save({ transaction });

    await recordAudit({
      operatorId: user.id,
      action: 'WITHDRAW_SWAP_REQUEST',
      target: `shift_swap_requests:${record.id}`,
      oldValue: { status: ShiftSwapStatus.PENDING },
      newValue: { status: ShiftSwapStatus.WITHDRAWN },
      ip
    });

    return record.reload({ transaction });
  });
}

async function rejectByApprover(id: number, user: AuthUser, ip: string, reason?: string) {
  if (user.role !== UserRole.OWNER && user.role !== UserRole.MANAGER) {
    throw forbidden('只有店长或老板可以审批拒绝');
  }

  return sequelize.transaction(async (transaction) => {
    const record = await ShiftSwapRequest.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!record) throw notFound('换班申请不存在');
    if (user.role === UserRole.MANAGER && user.storeId && record.storeId !== user.storeId) {
      throw forbidden('只能审批本店换班申请');
    }
    const previousStatus = record.status;
    assertTransition(previousStatus, ShiftSwapStatus.REJECTED);

    record.status = ShiftSwapStatus.REJECTED;
    record.rejectedAt = new Date();
    record.rejectReason = reason ?? record.rejectReason;
    await record.save({ transaction });

    await recordAudit({
      operatorId: user.id,
      action: 'REJECT_SWAP_REQUEST_BY_APPROVER',
      target: `shift_swap_requests:${record.id}`,
      oldValue: { status: previousStatus },
      newValue: { status: ShiftSwapStatus.REJECTED, reason: record.rejectReason },
      ip
    });

    return record.reload({ transaction });
  });
}

export {
  listSwapRequests,
  createSwapRequest,
  respondSwapRequest,
  approveSwapRequest,
  withdrawSwapRequest,
  rejectByApprover,
  isTerminal
};
