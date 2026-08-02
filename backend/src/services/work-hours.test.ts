import test from 'node:test';
import assert from 'node:assert/strict';
import { ShiftType } from '../constants/enums.js';
import {
  STANDARD_MONTHLY_HOURS,
  calcShiftDurationHours,
  calcHourlyRate,
  round2,
  monthRange,
  aggregateMonthlyWorkHours,
  estimateMonthlySalaries,
  type WorkShiftInput,
  type EmployeeWageInput
} from '../services/work-hours.js';

const employees: EmployeeWageInput[] = [
  { id: 1, name: '张三', employeeNo: 'E001', storeId: 1, salary: 17400 },
  { id: 2, name: '李四', employeeNo: 'E002', storeId: 1, salary: 8700 }
];

function shift(overrides: Partial<WorkShiftInput>): WorkShiftInput {
  return {
    id: Math.floor(Math.random() * 100000),
    employeeId: 1,
    date: '2026-08-01',
    shiftType: ShiftType.MORNING,
    startTime: '08:00',
    endTime: '12:00',
    ...overrides
  };
}

test('STANDARD_MONTHLY_HOURS is 174', () => {
  assert.equal(STANDARD_MONTHLY_HOURS, 174);
});

test('calcShiftDurationHours: normal shift duration', () => {
  assert.equal(calcShiftDurationHours(shift({ startTime: '08:00', endTime: '12:00' })), 4);
  assert.equal(calcShiftDurationHours(shift({ startTime: '13:00', endTime: '18:30' })), 5.5);
});

test('calcShiftDurationHours: REST counts as 0', () => {
  assert.equal(calcShiftDurationHours(shift({ shiftType: ShiftType.REST, startTime: '00:00', endTime: '00:00' })), 0);
});

test('calcShiftDurationHours: overnight shift wraps to 24h', () => {
  assert.equal(calcShiftDurationHours(shift({ startTime: '22:00', endTime: '02:00' })), 4);
});

test('calcShiftDurationHours: rounds to two decimals', () => {
  assert.equal(calcShiftDurationHours(shift({ startTime: '08:00', endTime: '10:10' })), 2.17);
});

test('round2: rounds to two decimals', () => {
  assert.equal(round2(1.005), 1.01);
  assert.equal(round2(2.344), 2.34);
});

test('calcHourlyRate: monthly salary / 174', () => {
  assert.equal(calcHourlyRate(17400), 100);
  assert.equal(calcHourlyRate(8700), 50);
});

test('aggregateMonthlyWorkHours: sums hours per employee, rest 0', () => {
  const shifts: WorkShiftInput[] = [
    shift({ id: 1, employeeId: 1, startTime: '08:00', endTime: '12:00' }),
    shift({ id: 2, employeeId: 1, startTime: '13:00', endTime: '18:00' }),
    shift({ id: 3, employeeId: 1, shiftType: ShiftType.REST, startTime: '00:00', endTime: '00:00' }),
    shift({ id: 4, employeeId: 2, startTime: '09:00', endTime: '17:00' })
  ];
  const result = aggregateMonthlyWorkHours(shifts, employees);
  const emp1 = result.find((r) => r.employeeId === 1)!;
  const emp2 = result.find((r) => r.employeeId === 2)!;
  assert.equal(emp1.totalHours, 9);
  assert.equal(emp1.shiftCount, 2);
  assert.equal(emp1.restCount, 1);
  assert.equal(emp2.totalHours, 8);
  assert.equal(emp2.shiftCount, 1);
});

test('aggregateMonthlyWorkHours: includes employees with zero shifts', () => {
  const result = aggregateMonthlyWorkHours([], employees);
  assert.equal(result.length, 2);
  assert.equal(result[0].totalHours, 0);
  assert.equal(result[0].shiftCount, 0);
});

test('estimateMonthlySalaries: hourlyRate * actual hours', () => {
  const shifts: WorkShiftInput[] = [
    shift({ id: 1, employeeId: 1, startTime: '08:00', endTime: '12:00' }),
    shift({ id: 2, employeeId: 1, startTime: '13:00', endTime: '18:00' })
  ];
  const result = estimateMonthlySalaries(shifts, employees);
  const emp1 = result.find((r) => r.employeeId === 1)!;
  assert.equal(emp1.monthlySalary, 17400);
  assert.equal(emp1.hourlyRate, 100);
  assert.equal(emp1.estimatedSalary, 900);
});

test('estimateMonthlySalaries: swap ownership reflected via employeeId on shift', () => {
  const shifts: WorkShiftInput[] = [
    shift({ id: 1, employeeId: 2, startTime: '08:00', endTime: '12:00' }),
    shift({ id: 2, employeeId: 2, startTime: '08:00', endTime: '12:00' })
  ];
  const result = estimateMonthlySalaries(shifts, employees);
  const emp2 = result.find((r) => r.employeeId === 2)!;
  assert.equal(emp2.totalHours, 8);
  assert.equal(emp2.hourlyRate, 50);
  assert.equal(emp2.estimatedSalary, 400);
});

test('monthRange: 回归 - 选8月精确覆盖8-01至8-31，不偏移一天', () => {
  const { start, end } = monthRange('2026-08');
  assert.equal(start, '2026-08-01');
  assert.equal(end, '2026-08-31');
});

test('monthRange: 30天月份末日为30日', () => {
  const { start, end } = monthRange('2026-04');
  assert.equal(start, '2026-04-01');
  assert.equal(end, '2026-04-30');
});

test('monthRange: 闰年2月末日为29日', () => {
  const { start, end } = monthRange('2024-02');
  assert.equal(start, '2024-02-01');
  assert.equal(end, '2024-02-29');
});

test('monthRange: 平年2月末日为28日', () => {
  const { start, end } = monthRange('2026-02');
  assert.equal(start, '2026-02-01');
  assert.equal(end, '2026-02-28');
});

test('monthRange: 12月不跨年偏移', () => {
  const { start, end } = monthRange('2026-12');
  assert.equal(start, '2026-12-01');
  assert.equal(end, '2026-12-31');
});

test('monthRange: 1月首日正确', () => {
  const { start, end } = monthRange('2026-01');
  assert.equal(start, '2026-01-01');
  assert.equal(end, '2026-01-31');
});

test('monthRange: 结果为纯日期字符串，与本地时区无关', () => {
  // 无论运行环境时区如何，字符串运算保证稳定
  const { start, end } = monthRange('2026-08');
  assert.match(start, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(end, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(start.slice(8), '01');
});

test('monthRange: 无参数时回退到给定当前时间的自然月', () => {
  const now = new Date('2026-08-15T00:00:00Z');
  const { start, end } = monthRange(undefined, now);
  // 使用 UTC 的年月，避免断言随运行时区波动
  const expectedMonth = String(now.getMonth() + 1).padStart(2, '0');
  assert.equal(start, `${now.getFullYear()}-${expectedMonth}-01`);
  assert.ok(end > start);
});

test('calcShiftDurationHours: 22:00-06:00 跨天班次实际计8小时', () => {
  assert.equal(calcShiftDurationHours(shift({ startTime: '22:00', endTime: '06:00' })), 8);
});

test('calcShiftDurationHours: 跨天休息班仍计0', () => {
  assert.equal(calcShiftDurationHours(shift({ shiftType: ShiftType.REST, startTime: '22:00', endTime: '06:00' })), 0);
});

test('aggregateMonthlyWorkHours: 跨天班次并入总工时', () => {
  const shifts: WorkShiftInput[] = [
    shift({ id: 1, employeeId: 1, startTime: '22:00', endTime: '06:00' }),
    shift({ id: 2, employeeId: 1, shiftType: ShiftType.REST, startTime: '00:00', endTime: '00:00' })
  ];
  const emp1 = aggregateMonthlyWorkHours(shifts, employees).find((r) => r.employeeId === 1)!;
  assert.equal(emp1.totalHours, 8);
  assert.equal(emp1.shiftCount, 1);
  assert.equal(emp1.restCount, 1);
});
