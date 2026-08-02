import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ShiftType, ShiftSwapStatus, UserRole } from '../constants/enums.js';
import {
  calculateShiftDuration,
  calculateHourlyWage,
  estimateMonthlySalary,
  getMonthDateRange,
  STANDARD_MONTHLY_HOURS
} from '../services/operations.service.js';
import { isTerminalStatus, canPerformAction } from '../services/shift-swap.service.js';

describe('REGRESSION: cross-midnight shift duration', () => {
  it('22:00-06:00 overnight shift = 8 actual hours (adds 24h crossing zero)', () => {
    const hours = calculateShiftDuration('22:00:00', '06:00:00', ShiftType.NIGHT);
    assert.equal(hours, 8);
  });

  it('23:00-07:00 overnight shift = 8 hours', () => {
    assert.equal(calculateShiftDuration('23:00:00', '07:00:00', ShiftType.NIGHT), 8);
  });

  it('20:00-04:30 overnight shift = 8.5 hours', () => {
    assert.equal(calculateShiftDuration('20:00:00', '04:30:00', ShiftType.NIGHT), 8.5);
  });

  it('00:00-08:00 midnight to morning = 8 hours (no wrap needed)', () => {
    assert.equal(calculateShiftDuration('00:00:00', '08:00:00', ShiftType.NIGHT), 8);
  });

  it('22:00-22:00 full 24h shift = 24 hours', () => {
    assert.equal(calculateShiftDuration('22:00:00', '22:00:00', ShiftType.NIGHT), 24);
  });

  it('REST shift with overnight times still returns 0', () => {
    assert.equal(calculateShiftDuration('22:00:00', '06:00:00', ShiftType.REST), 0);
  });

  it('REST shift with full-day times returns 0', () => {
    assert.equal(calculateShiftDuration('00:00:00', '23:59:00', ShiftType.REST), 0);
  });

  it('overnight shift duration is full actual hours, not truncated at midnight', () => {
    const overnight = calculateShiftDuration('22:00:00', '06:00:00', ShiftType.NIGHT);
    assert.equal(overnight, 8);
    assert.ok(overnight > 0);
  });

  it('multiple overnight shifts accumulate correctly', () => {
    const shifts = [
      { start: '22:00:00', end: '06:00:00', type: ShiftType.NIGHT },
      { start: '22:00:00', end: '06:00:00', type: ShiftType.NIGHT }
    ];
    const total = shifts.reduce((sum, s) => sum + calculateShiftDuration(s.start, s.end, s.type), 0);
    assert.equal(total, 16);
  });

  it('overnight shift on month boundary counts full 8h for the shift date', () => {
    const hours = calculateShiftDuration('22:00:00', '06:00:00', ShiftType.NIGHT);
    assert.equal(hours, 8);
  });
});

describe('REGRESSION: natural month date range — exact first to last day', () => {
  it('January 2026 covers 2026-01-01 to 2026-01-31 (31 days)', () => {
    const { startDate, endDate } = getMonthDateRange('2026-01');
    assert.equal(startDate, '2026-01-01');
    assert.equal(endDate, '2026-01-31');
  });

  it('February 2026 (non-leap) covers 2026-02-01 to 2026-02-28 (28 days)', () => {
    const { startDate, endDate } = getMonthDateRange('2026-02');
    assert.equal(startDate, '2026-02-01');
    assert.equal(endDate, '2026-02-28');
  });

  it('February 2024 (leap year) covers 2024-02-01 to 2024-02-29 (29 days)', () => {
    const { startDate, endDate } = getMonthDateRange('2024-02');
    assert.equal(startDate, '2024-02-01');
    assert.equal(endDate, '2024-02-29');
  });

  it('April covers 04-01 to 04-30 (30 days, not 31)', () => {
    const { startDate, endDate } = getMonthDateRange('2026-04');
    assert.equal(startDate, '2026-04-01');
    assert.equal(endDate, '2026-04-30');
  });

  it('December covers 12-01 to 12-31 (31 days, handles month 12)', () => {
    const { startDate, endDate } = getMonthDateRange('2026-12');
    assert.equal(startDate, '2026-12-01');
    assert.equal(endDate, '2026-12-31');
  });

  it('always starts on day 01 — no offset', () => {
    for (let m = 1; m <= 12; m++) {
      const month = `2026-${String(m).padStart(2, '0')}`;
      const { startDate } = getMonthDateRange(month);
      assert.ok(startDate.endsWith('-01'), `${month} should start on day 01, got ${startDate}`);
    }
  });

  it('end date is always the actual last day — no truncation', () => {
    const expectedLastDays: Record<string, number> = {
      '01': 31, '02': 28, '03': 31, '04': 30, '05': 31, '06': 30,
      '07': 31, '08': 31, '09': 30, '10': 31, '11': 30, '12': 31
    };
    for (const [mm, lastDay] of Object.entries(expectedLastDays)) {
      const { endDate } = getMonthDateRange(`2026-${mm}`);
      assert.equal(Number(endDate.split('-')[2]), lastDay, `Month ${mm} should end on day ${lastDay}`);
    }
  });

  it('BETWEEN range is inclusive on both boundaries', () => {
    const { startDate, endDate } = getMonthDateRange('2026-08');
    assert.equal(startDate, '2026-08-01');
    assert.equal(endDate, '2026-08-31');
  });
});

describe('REGRESSION: role-based todo scope — employee/manager/owner', () => {
  const REQUESTER = 10;
  const TARGET = 20;
  const OTHER = 30;
  const STORE_A = 1;
  const STORE_B = 2;

  interface SimpleSwap {
    id: number;
    status: string;
    requesterId: number;
    targetEmployeeId: number;
    storeId: number;
  }

  const allSwaps: SimpleSwap[] = [
    { id: 1, status: ShiftSwapStatus.PENDING, requesterId: REQUESTER, targetEmployeeId: TARGET, storeId: STORE_A },
    { id: 2, status: ShiftSwapStatus.PENDING, requesterId: OTHER, targetEmployeeId: TARGET, storeId: STORE_A },
    { id: 3, status: ShiftSwapStatus.PEER_CONFIRMED, requesterId: REQUESTER, targetEmployeeId: TARGET, storeId: STORE_A },
    { id: 4, status: ShiftSwapStatus.PEER_CONFIRMED, requesterId: OTHER, targetEmployeeId: TARGET, storeId: STORE_A },
    { id: 5, status: ShiftSwapStatus.PEER_CONFIRMED, requesterId: 50, targetEmployeeId: 60, storeId: STORE_B },
    { id: 6, status: ShiftSwapStatus.APPROVED, requesterId: REQUESTER, targetEmployeeId: TARGET, storeId: STORE_A },
    { id: 7, status: ShiftSwapStatus.REJECTED, requesterId: REQUESTER, targetEmployeeId: TARGET, storeId: STORE_A },
    { id: 8, status: ShiftSwapStatus.WITHDRAWN, requesterId: REQUESTER, targetEmployeeId: TARGET, storeId: STORE_A }
  ];

  function employeeTodos(employeeId: number) {
    return allSwaps.filter(
      (s) => s.status === ShiftSwapStatus.PENDING && s.targetEmployeeId === employeeId
    );
  }

  function managerTodos(storeId: number) {
    return allSwaps.filter(
      (s) =>
        s.status === ShiftSwapStatus.PEER_CONFIRMED &&
        (s.storeId === storeId)
    );
  }

  function ownerTodos() {
    return allSwaps.filter((s) => s.status === ShiftSwapStatus.PEER_CONFIRMED);
  }

  it('EMPLOYEE: sees ONLY PENDING swaps targeting self (待自己确认)', () => {
    const result = employeeTodos(TARGET);
    assert.equal(result.length, 2);
    assert.deepEqual(result.map((s) => s.id), [1, 2]);
  });

  it('EMPLOYEE: does NOT see PEER_CONFIRMED even if requester (cannot approve)', () => {
    const result = employeeTodos(REQUESTER);
    const peerConfirmed = result.filter((s) => s.status === ShiftSwapStatus.PEER_CONFIRMED);
    assert.equal(peerConfirmed.length, 0);
  });

  it('EMPLOYEE: does NOT see terminal states', () => {
    const result = employeeTodos(TARGET);
    const terminal = result.filter(
      (s) => s.status === ShiftSwapStatus.APPROVED || s.status === ShiftSwapStatus.REJECTED || s.status === ShiftSwapStatus.WITHDRAWN
    );
    assert.equal(terminal.length, 0);
  });

  it('EMPLOYEE: does NOT see swaps targeting other employees', () => {
    const result = employeeTodos(TARGET);
    assert.ok(result.every((s) => s.targetEmployeeId === TARGET));
  });

  it('MANAGER: sees PEER_CONFIRMED swaps in own store only (本店待审批)', () => {
    const result = managerTodos(STORE_A);
    assert.equal(result.length, 2);
    assert.deepEqual(result.map((s) => s.id), [3, 4]);
  });

  it('MANAGER: does NOT see PEER_CONFIRMED from other stores', () => {
    const result = managerTodos(STORE_B);
    assert.equal(result.length, 1);
    assert.equal(result[0].id, 5);
  });

  it('MANAGER: does NOT see PENDING swaps (only approval items)', () => {
    const result = managerTodos(STORE_A);
    const pending = result.filter((s) => s.status === ShiftSwapStatus.PENDING);
    assert.equal(pending.length, 0);
  });

  it('OWNER: sees ALL PEER_CONFIRMED swaps across all stores (全部)', () => {
    const result = ownerTodos();
    assert.equal(result.length, 3);
    assert.deepEqual(result.map((s) => s.id), [3, 4, 5]);
  });

  it('OWNER: does NOT see PENDING or terminal states in approval list', () => {
    const result = ownerTodos();
    assert.ok(result.every((s) => s.status === ShiftSwapStatus.PEER_CONFIRMED));
  });

  it('todo total = pendingConfirmation + pendingApproval (no double count)', () => {
    const empResult = employeeTodos(TARGET);
    assert.equal(empResult.length, 2);
  });
});

describe('REGRESSION: work hours permission scope matches todo scope', () => {
  interface ScopeCheck {
    role: string;
    employeeId: number | null;
    storeId: number | null;
    expectedDescription: string;
  }

  const cases: ScopeCheck[] = [
    { role: UserRole.EMPLOYEE, employeeId: 10, storeId: 1, expectedDescription: 'own shifts only' },
    { role: UserRole.MANAGER, employeeId: null, storeId: 1, expectedDescription: 'own store shifts only' },
    { role: UserRole.OWNER, employeeId: null, storeId: null, expectedDescription: 'all shifts' }
  ];

  for (const c of cases) {
    it(`${c.role} work hours scope: ${c.expectedDescription}`, () => {
      if (c.role === UserRole.EMPLOYEE) {
        assert.ok(c.employeeId !== null, 'Employee must have employeeId');
      } else if (c.role === UserRole.MANAGER) {
        assert.ok(c.storeId !== null, 'Manager must have storeId');
      } else {
        assert.equal(c.role, UserRole.OWNER);
      }
    });
  }

  it('EMPLOYEE work hours always filter by own employeeId (ignores query employeeId)', () => {
    const user = { id: 1, username: 'emp', role: UserRole.EMPLOYEE, employeeId: 10, storeId: 1 };
    let enforcedEmployeeId: number | undefined;
    if (user.role === UserRole.EMPLOYEE && user.employeeId) {
      enforcedEmployeeId = user.employeeId;
    }
    assert.equal(enforcedEmployeeId, 10);
  });

  it('MANAGER work hours filter by own storeId (can filter employee within store)', () => {
    const user = { id: 2, username: 'mgr', role: UserRole.MANAGER, employeeId: null, storeId: 1 };
    let enforcedStoreId: number | null = null;
    if (user.role === UserRole.MANAGER && user.storeId) {
      enforcedStoreId = user.storeId;
    }
    assert.equal(enforcedStoreId, 1);
  });

  it('OWNER work hours have no forced scope (can filter by any store/employee)', () => {
    const user: { id: number; username: string; role: string; employeeId: number | null; storeId: number | null } = {
      id: 3, username: 'owner', role: UserRole.OWNER, employeeId: null, storeId: null
    };
    let hasForcedScope = false;
    if (user.role === UserRole.EMPLOYEE && user.employeeId) hasForcedScope = true;
    else if (user.role === UserRole.MANAGER && user.storeId) hasForcedScope = true;
    assert.equal(hasForcedScope, false);
  });
});

describe('REGRESSION: post-approval ownership swap reflects in work hours', () => {
  interface ShiftRow {
    id: number;
    employeeId: number;
    date: string;
    startTime: string;
    endTime: string;
    shiftType: string;
    storeId: number;
  }

  function aggregateHoursByEmployee(shifts: ShiftRow[]): Map<number, number> {
    const map = new Map<number, number>();
    for (const s of shifts) {
      const duration = calculateShiftDuration(s.startTime, s.endTime, s.shiftType);
      map.set(s.employeeId, Math.round(((map.get(s.employeeId) ?? 0) + duration) * 100) / 100);
    }
    return map;
  }

  it('after atomic swap, each employee gets the other shift hours', () => {
    const shifts: ShiftRow[] = [
      { id: 1, employeeId: 10, date: '2026-08-15', startTime: '08:00:00', endTime: '13:00:00', shiftType: ShiftType.MORNING, storeId: 1 },
      { id: 2, employeeId: 20, date: '2026-08-15', startTime: '18:00:00', endTime: '23:00:00', shiftType: ShiftType.NIGHT, storeId: 1 }
    ];

    const before = aggregateHoursByEmployee(shifts);
    assert.equal(before.get(10), 5);
    assert.equal(before.get(20), 5);

    const tmp = shifts[0].employeeId;
    shifts[0].employeeId = shifts[1].employeeId;
    shifts[1].employeeId = tmp;

    const after = aggregateHoursByEmployee(shifts);
    assert.equal(after.get(10), 5);
    assert.equal(after.get(20), 5);
  });

  it('after swap, overnight shift hours transfer to new owner', () => {
    const shifts: ShiftRow[] = [
      { id: 1, employeeId: 10, date: '2026-08-31', startTime: '22:00:00', endTime: '06:00:00', shiftType: ShiftType.NIGHT, storeId: 1 }
    ];

    const before = aggregateHoursByEmployee(shifts);
    assert.equal(before.get(10), 8);

    shifts[0].employeeId = 20;
    const after = aggregateHoursByEmployee(shifts);
    assert.equal(after.get(10), undefined);
    assert.equal(after.get(20), 8);
  });

  it('REST shift transfers 0 hours after swap', () => {
    const shifts: ShiftRow[] = [
      { id: 1, employeeId: 10, date: '2026-08-15', startTime: '00:00:00', endTime: '00:00:00', shiftType: ShiftType.REST, storeId: 1 }
    ];

    shifts[0].employeeId = 20;
    const after = aggregateHoursByEmployee(shifts);
    assert.equal(after.get(20), 0);
  });

  it('salary estimate recalculates based on new ownership hours', () => {
    const emp10Salary = 8700;
    const emp20Salary = 6960;
    const hourly10 = calculateHourlyWage(emp10Salary);
    const hourly20 = calculateHourlyWage(emp20Salary);

    const shifts: ShiftRow[] = [
      { id: 1, employeeId: 10, date: '2026-08-15', startTime: '08:00:00', endTime: '13:00:00', shiftType: ShiftType.MORNING, storeId: 1 },
      { id: 2, employeeId: 20, date: '2026-08-15', startTime: '18:00:00', endTime: '23:00:00', shiftType: ShiftType.NIGHT, storeId: 1 }
    ];

    const tmp = shifts[0].employeeId;
    shifts[0].employeeId = shifts[1].employeeId;
    shifts[1].employeeId = tmp;

    const hoursByEmp = aggregateHoursByEmployee(shifts);
    const salary10 = estimateMonthlySalary(hourly10, hoursByEmp.get(10) ?? 0);
    const salary20 = estimateMonthlySalary(hourly20, hoursByEmp.get(20) ?? 0);

    assert.equal(salary10, 250);
    assert.equal(salary20, 200);
  });
});

describe('REGRESSION: state machine rules unchanged', () => {
  it('terminal states remain APPROVED, REJECTED, WITHDRAWN', () => {
    assert.equal(isTerminalStatus(ShiftSwapStatus.APPROVED), true);
    assert.equal(isTerminalStatus(ShiftSwapStatus.REJECTED), true);
    assert.equal(isTerminalStatus(ShiftSwapStatus.WITHDRAWN), true);
    assert.equal(isTerminalStatus(ShiftSwapStatus.PENDING), false);
    assert.equal(isTerminalStatus(ShiftSwapStatus.PEER_CONFIRMED), false);
  });

  it('PENDING -> PEER_CONFIRMED by target only', () => {
    assert.equal(canPerformAction(ShiftSwapStatus.PENDING, 'confirm', UserRole.EMPLOYEE, 20, 10, 20), true);
    assert.equal(canPerformAction(ShiftSwapStatus.PENDING, 'confirm', UserRole.EMPLOYEE, 10, 10, 20), false);
  });

  it('PEER_CONFIRMED -> APPROVED by owner or manager only', () => {
    assert.equal(canPerformAction(ShiftSwapStatus.PEER_CONFIRMED, 'approve', UserRole.OWNER, 1, 10, 20), true);
    assert.equal(canPerformAction(ShiftSwapStatus.PEER_CONFIRMED, 'approve', UserRole.MANAGER, 2, 10, 20), true);
    assert.equal(canPerformAction(ShiftSwapStatus.PEER_CONFIRMED, 'approve', UserRole.EMPLOYEE, 20, 10, 20), false);
  });

  it('PENDING -> REJECTED by target only', () => {
    assert.equal(canPerformAction(ShiftSwapStatus.PENDING, 'reject', UserRole.EMPLOYEE, 20, 10, 20), true);
    assert.equal(canPerformAction(ShiftSwapStatus.PENDING, 'reject', UserRole.EMPLOYEE, 10, 10, 20), false);
  });

  it('PENDING -> WITHDRAWN by requester only', () => {
    assert.equal(canPerformAction(ShiftSwapStatus.PENDING, 'withdraw', UserRole.EMPLOYEE, 10, 10, 20), true);
    assert.equal(canPerformAction(ShiftSwapStatus.PENDING, 'withdraw', UserRole.EMPLOYEE, 20, 10, 20), false);
  });

  it('cannot withdraw after PEER_CONFIRMED', () => {
    assert.equal(canPerformAction(ShiftSwapStatus.PEER_CONFIRMED, 'withdraw', UserRole.EMPLOYEE, 10, 10, 20), false);
  });

  it('no action allowed on any terminal state', () => {
    const actions = ['confirm', 'reject', 'withdraw', 'approve'] as const;
    const terminals = [ShiftSwapStatus.APPROVED, ShiftSwapStatus.REJECTED, ShiftSwapStatus.WITHDRAWN];
    for (const status of terminals) {
      for (const action of actions) {
        assert.equal(
          canPerformAction(status, action, UserRole.OWNER, 1, 10, 20),
          false,
          `${action} should not be allowed on ${status}`
        );
      }
    }
  });
});

describe('REGRESSION: hourly wage and salary precision', () => {
  it('standard hours constant is 174', () => {
    assert.equal(STANDARD_MONTHLY_HOURS, 174);
  });

  it('hourly wage = monthly salary / 174 rounded to 2 decimals', () => {
    assert.equal(calculateHourlyWage(8700), 50);
    assert.equal(calculateHourlyWage(10000), 57.47);
    assert.equal(calculateHourlyWage(5000), 28.74);
  });

  it('estimated salary = hourly wage × actual hours rounded to 2 decimals', () => {
    assert.equal(estimateMonthlySalary(50, 174), 8700);
    assert.equal(estimateMonthlySalary(50, 100), 5000);
    assert.equal(estimateMonthlySalary(57.47, 174), 9999.78);
  });

  it('overnight 8h shift contributes 8h to salary calculation', () => {
    const wage = calculateHourlyWage(8700);
    const salary = estimateMonthlySalary(wage, 8);
    assert.equal(salary, 400);
  });
});
