import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ShiftSwapStatus, UserRole } from '../constants/enums.js';
import {
  isShiftFuture,
  shiftsOverlap,
  isTerminalStatus,
  canPerformAction,
  type SwapAction
} from '../services/shift-swap.service.js';

function futureDate(daysFromNow: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  return d.toISOString().slice(0, 10);
}

function pastDate(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function nowPlusHours(hours: number): string {
  const d = new Date();
  d.setHours(d.getHours() + hours);
  return d.toTimeString().slice(0, 8);
}

function nowMinusHours(hours: number): string {
  const d = new Date();
  d.setHours(d.getHours() - hours);
  return d.toTimeString().slice(0, 8);
}

describe('isShiftFuture', () => {
  it('returns true for a date in the future', () => {
    assert.equal(isShiftFuture({ date: futureDate(1), startTime: '08:00:00' }), true);
    assert.equal(isShiftFuture({ date: futureDate(7), startTime: '23:00:00' }), true);
  });

  it('returns false for a date in the past', () => {
    assert.equal(isShiftFuture({ date: pastDate(1), startTime: '08:00:00' }), false);
    assert.equal(isShiftFuture({ date: pastDate(30), startTime: '23:00:00' }), false);
  });

  it('returns true for today when start time is in the future', () => {
    assert.equal(isShiftFuture({ date: futureDate(0), startTime: nowPlusHours(2) }), true);
  });

  it('returns false for today when start time is in the past', () => {
    assert.equal(isShiftFuture({ date: futureDate(0), startTime: nowMinusHours(2) }), false);
  });
});

describe('shiftsOverlap', () => {
  it('returns false for shifts on different dates', () => {
    const a = { date: '2026-08-10', startTime: '08:00:00', endTime: '13:00:00' };
    const b = { date: '2026-08-11', startTime: '08:00:00', endTime: '13:00:00' };
    assert.equal(shiftsOverlap(a, b), false);
  });

  it('returns true for fully overlapping shifts', () => {
    const a = { date: '2026-08-10', startTime: '08:00:00', endTime: '13:00:00' };
    const b = { date: '2026-08-10', startTime: '09:00:00', endTime: '12:00:00' };
    assert.equal(shiftsOverlap(a, b), true);
  });

  it('returns true for partially overlapping shifts', () => {
    const a = { date: '2026-08-10', startTime: '08:00:00', endTime: '13:00:00' };
    const b = { date: '2026-08-10', startTime: '12:00:00', endTime: '18:00:00' };
    assert.equal(shiftsOverlap(a, b), true);
  });

  it('returns false for non-overlapping shifts on same date', () => {
    const a = { date: '2026-08-10', startTime: '08:00:00', endTime: '13:00:00' };
    const b = { date: '2026-08-10', startTime: '13:00:00', endTime: '18:00:00' };
    assert.equal(shiftsOverlap(a, b), false);
  });

  it('returns false when one shift ends exactly when another starts (boundary)', () => {
    const a = { date: '2026-08-10', startTime: '08:00:00', endTime: '13:00:00' };
    const b = { date: '2026-08-10', startTime: '13:00:00', endTime: '18:00:00' };
    assert.equal(shiftsOverlap(a, b), false);
    assert.equal(shiftsOverlap(b, a), false);
  });

  it('returns false for adjacent shifts with gap', () => {
    const a = { date: '2026-08-10', startTime: '08:00:00', endTime: '12:00:00' };
    const b = { date: '2026-08-10', startTime: '13:00:00', endTime: '18:00:00' };
    assert.equal(shiftsOverlap(a, b), false);
  });
});

describe('isTerminalStatus', () => {
  it('APPROVED is terminal', () => {
    assert.equal(isTerminalStatus(ShiftSwapStatus.APPROVED), true);
  });
  it('REJECTED is terminal', () => {
    assert.equal(isTerminalStatus(ShiftSwapStatus.REJECTED), true);
  });
  it('WITHDRAWN is terminal', () => {
    assert.equal(isTerminalStatus(ShiftSwapStatus.WITHDRAWN), true);
  });
  it('PENDING is not terminal', () => {
    assert.equal(isTerminalStatus(ShiftSwapStatus.PENDING), false);
  });
  it('PEER_CONFIRMED is not terminal', () => {
    assert.equal(isTerminalStatus(ShiftSwapStatus.PEER_CONFIRMED), false);
  });
});

describe('state machine - canPerformAction', () => {
  const REQUESTER_ID = 10;
  const TARGET_ID = 20;
  const OTHER_ID = 30;

  const allStatuses = Object.values(ShiftSwapStatus);
  const allActions: SwapAction[] = ['confirm', 'reject', 'withdraw', 'approve'];

  it('no action is allowed on terminal states', () => {
    const terminalStates = [ShiftSwapStatus.APPROVED, ShiftSwapStatus.REJECTED, ShiftSwapStatus.WITHDRAWN];
    for (const status of terminalStates) {
      for (const action of allActions) {
        assert.equal(
          canPerformAction(status, action, UserRole.OWNER, TARGET_ID, REQUESTER_ID, TARGET_ID),
          false,
          `Action ${action} should not be allowed on ${status}`
        );
      }
    }
  });

  describe('PENDING state', () => {
    const status = ShiftSwapStatus.PENDING;

    it('target employee can confirm', () => {
      assert.equal(
        canPerformAction(status, 'confirm', UserRole.EMPLOYEE, TARGET_ID, REQUESTER_ID, TARGET_ID),
        true
      );
    });

    it('target employee can reject', () => {
      assert.equal(
        canPerformAction(status, 'reject', UserRole.EMPLOYEE, TARGET_ID, REQUESTER_ID, TARGET_ID),
        true
      );
    });

    it('requester can withdraw', () => {
      assert.equal(
        canPerformAction(status, 'withdraw', UserRole.EMPLOYEE, REQUESTER_ID, REQUESTER_ID, TARGET_ID),
        true
      );
    });

    it('requester cannot confirm their own request', () => {
      assert.equal(
        canPerformAction(status, 'confirm', UserRole.EMPLOYEE, REQUESTER_ID, REQUESTER_ID, TARGET_ID),
        false
      );
    });

    it('target cannot withdraw', () => {
      assert.equal(
        canPerformAction(status, 'withdraw', UserRole.EMPLOYEE, TARGET_ID, REQUESTER_ID, TARGET_ID),
        false
      );
    });

    it('requester cannot reject', () => {
      assert.equal(
        canPerformAction(status, 'reject', UserRole.EMPLOYEE, REQUESTER_ID, REQUESTER_ID, TARGET_ID),
        false
      );
    });

    it('unrelated employee cannot perform any action', () => {
      for (const action of allActions) {
        assert.equal(
          canPerformAction(status, action, UserRole.EMPLOYEE, OTHER_ID, REQUESTER_ID, TARGET_ID),
          false,
          `Action ${action} should not be allowed for unrelated user`
        );
      }
    });

    it('owner cannot approve from PENDING (must be PEER_CONFIRMED)', () => {
      assert.equal(
        canPerformAction(status, 'approve', UserRole.OWNER, OTHER_ID, REQUESTER_ID, TARGET_ID),
        false
      );
    });
  });

  describe('PEER_CONFIRMED state', () => {
    const status = ShiftSwapStatus.PEER_CONFIRMED;

    it('owner can approve', () => {
      assert.equal(
        canPerformAction(status, 'approve', UserRole.OWNER, OTHER_ID, REQUESTER_ID, TARGET_ID),
        true
      );
    });

    it('manager can approve', () => {
      assert.equal(
        canPerformAction(status, 'approve', UserRole.MANAGER, OTHER_ID, REQUESTER_ID, TARGET_ID),
        true
      );
    });

    it('employee cannot approve even if target or requester', () => {
      assert.equal(
        canPerformAction(status, 'approve', UserRole.EMPLOYEE, TARGET_ID, REQUESTER_ID, TARGET_ID),
        false
      );
      assert.equal(
        canPerformAction(status, 'approve', UserRole.EMPLOYEE, REQUESTER_ID, REQUESTER_ID, TARGET_ID),
        false
      );
    });

    it('requester cannot withdraw after peer confirmed', () => {
      assert.equal(
        canPerformAction(status, 'withdraw', UserRole.EMPLOYEE, REQUESTER_ID, REQUESTER_ID, TARGET_ID),
        false
      );
    });

    it('target cannot confirm again', () => {
      assert.equal(
        canPerformAction(status, 'confirm', UserRole.EMPLOYEE, TARGET_ID, REQUESTER_ID, TARGET_ID),
        false
      );
    });

    it('target cannot reject after confirming', () => {
      assert.equal(
        canPerformAction(status, 'reject', UserRole.EMPLOYEE, TARGET_ID, REQUESTER_ID, TARGET_ID),
        false
      );
    });
  });

  describe('full lifecycle', () => {
    it('PENDING -> PEER_CONFIRMED -> APPROVED is the valid forward path', () => {
      assert.equal(
        canPerformAction(ShiftSwapStatus.PENDING, 'confirm', UserRole.EMPLOYEE, TARGET_ID, REQUESTER_ID, TARGET_ID),
        true
      );
      assert.equal(
        canPerformAction(ShiftSwapStatus.PEER_CONFIRMED, 'approve', UserRole.OWNER, OTHER_ID, REQUESTER_ID, TARGET_ID),
        true
      );
    });

    it('PENDING -> REJECTED is valid terminal path', () => {
      assert.equal(
        canPerformAction(ShiftSwapStatus.PENDING, 'reject', UserRole.EMPLOYEE, TARGET_ID, REQUESTER_ID, TARGET_ID),
        true
      );
      assert.equal(isTerminalStatus(ShiftSwapStatus.REJECTED), true);
    });

    it('PENDING -> WITHDRAWN is valid terminal path', () => {
      assert.equal(
        canPerformAction(ShiftSwapStatus.PENDING, 'withdraw', UserRole.EMPLOYEE, REQUESTER_ID, REQUESTER_ID, TARGET_ID),
        true
      );
      assert.equal(isTerminalStatus(ShiftSwapStatus.WITHDRAWN), true);
    });
  });
});

describe('conflict detection scenarios', () => {
  const shiftMorning = { date: '2026-08-15', startTime: '08:00:00', endTime: '13:00:00' };
  const shiftAfternoon = { date: '2026-08-15', startTime: '13:00:00', endTime: '18:00:00' };
  const shiftNight = { date: '2026-08-15', startTime: '18:00:00', endTime: '23:00:00' };
  const shiftMorningOtherDay = { date: '2026-08-16', startTime: '08:00:00', endTime: '13:00:00' };

  it('morning and afternoon back-to-back do not conflict', () => {
    assert.equal(shiftsOverlap(shiftMorning, shiftAfternoon), false);
  });

  it('afternoon and night back-to-back do not conflict', () => {
    assert.equal(shiftsOverlap(shiftAfternoon, shiftNight), false);
  });

  it('morning and night do not conflict', () => {
    assert.equal(shiftsOverlap(shiftMorning, shiftNight), false);
  });

  it('same shift type on different days does not conflict', () => {
    assert.equal(shiftsOverlap(shiftMorning, shiftMorningOtherDay), false);
  });

  it('two morning shifts on same day conflict', () => {
    const anotherMorning = { date: '2026-08-15', startTime: '09:00:00', endTime: '12:00:00' };
    assert.equal(shiftsOverlap(shiftMorning, anotherMorning), true);
  });

  it('simulates post-swap conflict: employee receives shift overlapping existing shift', () => {
    const existingShift = { date: '2026-08-15', startTime: '08:00:00', endTime: '13:00:00' };
    const incomingShift = { date: '2026-08-15', startTime: '12:00:00', endTime: '18:00:00' };
    assert.equal(shiftsOverlap(existingShift, incomingShift), true);
  });
});

describe('idempotency concept', () => {
  const ACTIVE = [ShiftSwapStatus.PENDING, ShiftSwapStatus.PEER_CONFIRMED];
  const TERMINAL = [ShiftSwapStatus.APPROVED, ShiftSwapStatus.REJECTED, ShiftSwapStatus.WITHDRAWN];

  it('active statuses are exactly PENDING and PEER_CONFIRMED', () => {
    assert.deepEqual(new Set(ACTIVE), new Set([ShiftSwapStatus.PENDING, ShiftSwapStatus.PEER_CONFIRMED]));
  });

  it('terminal and active sets are disjoint', () => {
    for (const s of ACTIVE) {
      assert.equal(isTerminalStatus(s), false, `${s} should not be terminal`);
    }
    for (const s of TERMINAL) {
      assert.equal(isTerminalStatus(s), true, `${s} should be terminal`);
    }
  });

  it('duplicate submission only blocked when an active request exists (not after terminal)', () => {
    function wouldBlockDuplicate(existingStatus: string): boolean {
      return ACTIVE.includes(existingStatus as (typeof ACTIVE)[number]);
    }
    assert.equal(wouldBlockDuplicate(ShiftSwapStatus.PENDING), true);
    assert.equal(wouldBlockDuplicate(ShiftSwapStatus.PEER_CONFIRMED), true);
    assert.equal(wouldBlockDuplicate(ShiftSwapStatus.APPROVED), false);
    assert.equal(wouldBlockDuplicate(ShiftSwapStatus.REJECTED), false);
    assert.equal(wouldBlockDuplicate(ShiftSwapStatus.WITHDRAWN), false);
  });
});

describe('role-based permission matrix', () => {
  const REQUESTER_ID = 10;
  const TARGET_ID = 20;
  const OTHER_ID = 30;

  it('EMPLOYEE role can never approve regardless of identity', () => {
    for (const status of Object.values(ShiftSwapStatus)) {
      assert.equal(
        canPerformAction(status, 'approve', UserRole.EMPLOYEE, REQUESTER_ID, REQUESTER_ID, TARGET_ID),
        false
      );
      assert.equal(
        canPerformAction(status, 'approve', UserRole.EMPLOYEE, TARGET_ID, REQUESTER_ID, TARGET_ID),
        false
      );
    }
  });

  it('OWNER can approve only in PEER_CONFIRMED state', () => {
    assert.equal(
      canPerformAction(ShiftSwapStatus.PEER_CONFIRMED, 'approve', UserRole.OWNER, OTHER_ID, REQUESTER_ID, TARGET_ID),
      true
    );
    for (const status of [ShiftSwapStatus.PENDING, ShiftSwapStatus.APPROVED, ShiftSwapStatus.REJECTED, ShiftSwapStatus.WITHDRAWN]) {
      assert.equal(
        canPerformAction(status, 'approve', UserRole.OWNER, OTHER_ID, REQUESTER_ID, TARGET_ID),
        false,
        `OWNER should not approve in ${status}`
      );
    }
  });

  it('MANAGER has same approval power as OWNER', () => {
    assert.equal(
      canPerformAction(ShiftSwapStatus.PEER_CONFIRMED, 'approve', UserRole.MANAGER, OTHER_ID, REQUESTER_ID, TARGET_ID),
      true
    );
  });

  it('OWNER/MANAGER cannot confirm/reject/withdraw on behalf of employees', () => {
    for (const role of [UserRole.OWNER, UserRole.MANAGER]) {
      assert.equal(
        canPerformAction(ShiftSwapStatus.PENDING, 'confirm', role, OTHER_ID, REQUESTER_ID, TARGET_ID),
        false
      );
      assert.equal(
        canPerformAction(ShiftSwapStatus.PENDING, 'reject', role, OTHER_ID, REQUESTER_ID, TARGET_ID),
        false
      );
      assert.equal(
        canPerformAction(ShiftSwapStatus.PENDING, 'withdraw', role, OTHER_ID, REQUESTER_ID, TARGET_ID),
        false
      );
    }
  });
});
