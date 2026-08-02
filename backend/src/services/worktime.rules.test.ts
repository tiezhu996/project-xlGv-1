import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MONTHLY_STANDARD_HOURS,
  estimatedWage,
  hourlyRate,
  monthRange,
  round2,
  shiftHours,
  sumMonthHours,
  toMonth,
  type ShiftDuration
} from './worktime.rules.js';

const shift = (over: Partial<ShiftDuration>): ShiftDuration => ({
  date: '2026-08-04',
  startTime: '08:00:00',
  endTime: '12:00:00',
  shiftType: 'MORNING',
  ...over
});

test('round2 保留两位小数', () => {
  assert.equal(round2(1.005), 1.01);
  assert.equal(round2(2.344), 2.34);
  assert.equal(round2(10), 10);
});

test('toMonth 提取 YYYY-MM', () => {
  assert.equal(toMonth('2026-08-04'), '2026-08');
});

test('shiftHours 正常计算时长', () => {
  assert.equal(shiftHours(shift({ startTime: '08:00:00', endTime: '12:00:00' })), 4);
  assert.equal(shiftHours(shift({ startTime: '08:30:00', endTime: '13:30:00' })), 5);
  assert.equal(shiftHours(shift({ startTime: '14:00:00', endTime: '18:30:00' })), 4.5);
});

test('shiftHours 休息计 0', () => {
  assert.equal(shiftHours(shift({ shiftType: 'REST', startTime: '00:00:00', endTime: '00:00:00' })), 0);
  // 休息即使有时间段也计 0
  assert.equal(shiftHours(shift({ shiftType: 'REST', startTime: '08:00:00', endTime: '12:00:00' })), 0);
});

test('shiftHours 零长度计 0（同一时刻，非跨天）', () => {
  assert.equal(shiftHours(shift({ startTime: '12:00:00', endTime: '12:00:00' })), 0);
});

test('shiftHours 跨天班次加24小时按实际时长计算', () => {
  // 22:00 - 06:00 = 8 小时
  assert.equal(shiftHours(shift({ startTime: '22:00:00', endTime: '06:00:00' })), 8);
  // 18:00 - 08:00 = 14 小时（原 bug 场景，曾被计为 0）
  assert.equal(shiftHours(shift({ startTime: '18:00:00', endTime: '08:00:00' })), 14);
  // 23:30 - 07:15 = 7.75 小时
  assert.equal(shiftHours(shift({ startTime: '23:30:00', endTime: '07:15:00' })), 7.75);
  // 跨天休息仍计 0
  assert.equal(shiftHours(shift({ shiftType: 'REST', startTime: '22:00:00', endTime: '06:00:00' })), 0);
});

test('monthRange 恰好覆盖自然月首日至末日，不偏移不截断', () => {
  assert.deepEqual(monthRange('2026-08'), { start: '2026-08-01', nextStart: '2026-09-01' });
  // 跨年：12 月 -> 次年 1 月
  assert.deepEqual(monthRange('2026-12'), { start: '2026-12-01', nextStart: '2027-01-01' });
  // 2 月（含末日 28/29 均落在半开区间内）
  assert.deepEqual(monthRange('2024-02'), { start: '2024-02-01', nextStart: '2024-03-01' });
});

test('sumMonthHours 汇总并保留两位小数', () => {
  const hours = sumMonthHours([
    shift({ startTime: '08:00:00', endTime: '12:00:00' }), // 4
    shift({ startTime: '13:00:00', endTime: '18:30:00' }), // 5.5
    shift({ shiftType: 'REST', startTime: '00:00:00', endTime: '00:00:00' }) // 0
  ]);
  assert.equal(hours, 9.5);
});

test('hourlyRate 月薪÷174', () => {
  assert.equal(hourlyRate(17400), 100);
  assert.equal(hourlyRate(16000), round2(16000 / 174)); // 91.95
  assert.equal(MONTHLY_STANDARD_HOURS, 174);
});

test('hourlyRate 非正月薪返回 0', () => {
  assert.equal(hourlyRate(0), 0);
  assert.equal(hourlyRate(-100), 0);
});

test('estimatedWage 时薪×实际工时', () => {
  // 月薪17400 -> 时薪100; 实际80小时 -> 8000
  assert.equal(estimatedWage(17400, 80), 8000);
  // 保留两位小数
  assert.equal(estimatedWage(16000, 40), round2(round2(16000 / 174) * 40));
});
