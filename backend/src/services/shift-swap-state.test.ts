import test from 'node:test';
import assert from 'node:assert/strict';
import { ShiftSwapStatus } from '../constants/enums.js';
import {
  canTransition,
  assertTransition,
  isTerminal,
  shiftsOverlap,
  hasConflict,
  isShiftFuture,
  buildIdempotencyKey
} from '../services/shift-swap-state.js';

test('state machine: allows PENDING -> PEER_CONFIRMED / REJECTED / WITHDRAWN', () => {
  assert.equal(canTransition(ShiftSwapStatus.PENDING, ShiftSwapStatus.PEER_CONFIRMED), true);
  assert.equal(canTransition(ShiftSwapStatus.PENDING, ShiftSwapStatus.REJECTED), true);
  assert.equal(canTransition(ShiftSwapStatus.PENDING, ShiftSwapStatus.WITHDRAWN), true);
});

test('state machine: PENDING cannot go directly to APPROVED', () => {
  assert.equal(canTransition(ShiftSwapStatus.PENDING, ShiftSwapStatus.APPROVED), false);
});

test('state machine: PEER_CONFIRMED can go APPROVED / REJECTED / WITHDRAWN', () => {
  assert.equal(canTransition(ShiftSwapStatus.PEER_CONFIRMED, ShiftSwapStatus.APPROVED), true);
  assert.equal(canTransition(ShiftSwapStatus.PEER_CONFIRMED, ShiftSwapStatus.REJECTED), true);
  assert.equal(canTransition(ShiftSwapStatus.PEER_CONFIRMED, ShiftSwapStatus.WITHDRAWN), true);
});

test('state machine: terminal statuses cannot transition', () => {
  for (const terminal of [ShiftSwapStatus.APPROVED, ShiftSwapStatus.REJECTED, ShiftSwapStatus.WITHDRAWN]) {
    assert.equal(isTerminal(terminal), true);
    assert.equal(canTransition(terminal, ShiftSwapStatus.PENDING), false);
    assert.throws(() => assertTransition(terminal, ShiftSwapStatus.PENDING), /终态/);
  }
});

test('state machine: invalid transition throws with 409', () => {
  try {
    assertTransition(ShiftSwapStatus.PENDING, ShiftSwapStatus.APPROVED);
    assert.fail('expected throw');
  } catch (error) {
    assert.equal((error as { status: number }).status, 409);
  }
});

test('shiftsOverlap: same day overlapping times conflict', () => {
  const a = { date: '2026-09-01', startTime: '08:00', endTime: '12:00' };
  const b = { date: '2026-09-01', startTime: '11:00', endTime: '15:00' };
  assert.equal(shiftsOverlap(a, b), true);
});

test('shiftsOverlap: adjacent shifts do not conflict', () => {
  const a = { date: '2026-09-01', startTime: '08:00', endTime: '12:00' };
  const b = { date: '2026-09-01', startTime: '12:00', endTime: '16:00' };
  assert.equal(shiftsOverlap(a, b), false);
});

test('shiftsOverlap: different dates do not conflict', () => {
  const a = { date: '2026-09-01', startTime: '08:00', endTime: '12:00' };
  const b = { date: '2026-09-02', startTime: '08:00', endTime: '12:00' };
  assert.equal(shiftsOverlap(a, b), false);
});

test('hasConflict: excludes the candidate itself by id', () => {
  const candidate = { id: 1, date: '2026-09-01', startTime: '08:00', endTime: '12:00' };
  const others = [
    { id: 1, date: '2026-09-01', startTime: '08:00', endTime: '12:00' },
    { id: 2, date: '2026-09-01', startTime: '13:00', endTime: '17:00' }
  ];
  assert.equal(hasConflict(candidate, others), false);
});

test('hasConflict: detects overlap with another shift', () => {
  const candidate = { id: 10, date: '2026-09-01', startTime: '08:00', endTime: '12:00' };
  const others = [{ id: 2, date: '2026-09-01', startTime: '11:30', endTime: '14:00' }];
  assert.equal(hasConflict(candidate, others), true);
});

test('isShiftFuture: future date returns true', () => {
  const now = new Date('2026-08-01T08:00:00Z');
  assert.equal(isShiftFuture({ date: '2026-09-01', startTime: '08:00' }, now), true);
});

test('isShiftFuture: past date returns false', () => {
  const now = new Date('2026-08-01T08:00:00Z');
  assert.equal(isShiftFuture({ date: '2026-07-01', startTime: '08:00' }, now), false);
});

test('buildIdempotencyKey: deterministic for same inputs', () => {
  const key1 = buildIdempotencyKey(3, 101, 202);
  const key2 = buildIdempotencyKey(3, 101, 202);
  assert.equal(key1, key2);
  assert.equal(key1, 'swap:3:101:202');
});

test('buildIdempotencyKey: differs when parties swapped', () => {
  const key1 = buildIdempotencyKey(3, 101, 202);
  const key2 = buildIdempotencyKey(4, 202, 101);
  assert.notEqual(key1, key2);
});
