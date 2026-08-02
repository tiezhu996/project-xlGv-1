import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShiftSwapStatus } from '../constants/enums.js';
import {
  detectSwapConflicts,
  isFutureUnstarted,
  isOverlapping,
  isTerminal,
  nextStatus,
  toTimestamp,
  type ShiftLike
} from './shift-swap.rules.js';

const shift = (over: Partial<ShiftLike>): ShiftLike => ({
  id: 1,
  employeeId: 10,
  storeId: 1,
  date: '2099-01-01',
  startTime: '08:00:00',
  endTime: '12:00:00',
  ...over
});

test('isTerminal 仅对终态返回 true', () => {
  assert.equal(isTerminal(ShiftSwapStatus.APPROVED), true);
  assert.equal(isTerminal(ShiftSwapStatus.REJECTED), true);
  assert.equal(isTerminal(ShiftSwapStatus.WITHDRAWN), true);
  assert.equal(isTerminal(ShiftSwapStatus.PENDING), false);
  assert.equal(isTerminal(ShiftSwapStatus.PEER_CONFIRMED), false);
});

test('nextStatus 允许合法流转', () => {
  assert.equal(nextStatus('CONFIRM', ShiftSwapStatus.PENDING), ShiftSwapStatus.PEER_CONFIRMED);
  assert.equal(nextStatus('WITHDRAW', ShiftSwapStatus.PENDING), ShiftSwapStatus.WITHDRAWN);
  assert.equal(nextStatus('REJECT_BY_PEER', ShiftSwapStatus.PENDING), ShiftSwapStatus.REJECTED);
  assert.equal(nextStatus('APPROVE', ShiftSwapStatus.PEER_CONFIRMED), ShiftSwapStatus.APPROVED);
  assert.equal(nextStatus('REJECT_BY_APPROVER', ShiftSwapStatus.PEER_CONFIRMED), ShiftSwapStatus.REJECTED);
});

test('nextStatus 拒绝非法流转', () => {
  // 不能从 PEER_CONFIRMED 再确认
  assert.throws(() => nextStatus('CONFIRM', ShiftSwapStatus.PEER_CONFIRMED), /不允许/);
  // 不能从 PEER_CONFIRMED 撤回（撤回仅限 PENDING）
  assert.throws(() => nextStatus('WITHDRAW', ShiftSwapStatus.PEER_CONFIRMED), /不允许/);
  // 不能在 PENDING 直接审批
  assert.throws(() => nextStatus('APPROVE', ShiftSwapStatus.PENDING), /不允许/);
  // 终态不可再流转
  assert.throws(() => nextStatus('APPROVE', ShiftSwapStatus.APPROVED), /不允许/);
});

test('isFutureUnstarted 基于开始时间判断', () => {
  assert.equal(isFutureUnstarted(shift({ date: '2099-01-01' })), true);
  assert.equal(isFutureUnstarted(shift({ date: '2000-01-01' })), false);
});

test('isOverlapping 检测同日区间重叠', () => {
  const a = shift({ id: 1, startTime: '08:00:00', endTime: '12:00:00' });
  const b = shift({ id: 2, startTime: '11:00:00', endTime: '15:00:00' });
  const c = shift({ id: 3, startTime: '12:00:00', endTime: '16:00:00' });
  assert.equal(isOverlapping(a, b), true); // 相交
  assert.equal(isOverlapping(a, c), false); // 首尾相接不算冲突
  assert.equal(isOverlapping(a, shift({ id: 4, date: '2099-01-02' })), false); // 不同日
  // 零长度（休息）班次不产生冲突
  assert.equal(isOverlapping(a, shift({ id: 5, startTime: '00:00:00', endTime: '00:00:00' })), false);
});

test('detectSwapConflicts 无冲突时返回空', () => {
  const requesterShift = shift({ id: 1, employeeId: 10, startTime: '08:00:00', endTime: '12:00:00' });
  const targetShift = shift({ id: 2, employeeId: 20, startTime: '13:00:00', endTime: '17:00:00' });
  const conflicts = detectSwapConflicts(requesterShift, targetShift, [requesterShift, targetShift]);
  assert.deepEqual(conflicts, []);
});

test('detectSwapConflicts 检出接手后冲突', () => {
  const requesterShift = shift({ id: 1, employeeId: 10, startTime: '08:00:00', endTime: '12:00:00' });
  const targetShift = shift({ id: 2, employeeId: 20, startTime: '13:00:00', endTime: '17:00:00' });
  // 发起人另有一个 13-15 班次，接手 target(13-17) 会冲突
  const requesterOther = shift({ id: 3, employeeId: 10, startTime: '13:00:00', endTime: '15:00:00' });
  const conflicts = detectSwapConflicts(requesterShift, targetShift, [
    requesterShift,
    targetShift,
    requesterOther
  ]);
  assert.equal(conflicts.length, 1);
  assert.match(conflicts[0], /员工 10/);
});

test('detectSwapConflicts 检出对方接手后冲突', () => {
  const requesterShift = shift({ id: 1, employeeId: 10, startTime: '08:00:00', endTime: '12:00:00' });
  const targetShift = shift({ id: 2, employeeId: 20, startTime: '13:00:00', endTime: '17:00:00' });
  // 对方另有 09-11 班次，接手 requester(08-12) 会冲突
  const targetOther = shift({ id: 4, employeeId: 20, startTime: '09:00:00', endTime: '11:00:00' });
  const conflicts = detectSwapConflicts(requesterShift, targetShift, [
    requesterShift,
    targetShift,
    targetOther
  ]);
  assert.equal(conflicts.length, 1);
  assert.match(conflicts[0], /员工 20/);
});

test('toTimestamp 组合日期时间', () => {
  assert.equal(toTimestamp('2099-01-01', '08:00:00'), new Date('2099-01-01T08:00:00').getTime());
});
