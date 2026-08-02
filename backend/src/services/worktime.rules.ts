/**
 * 月度工时与薪资折算的纯函数集合（不依赖数据库，便于单元测试）。
 * 口径：
 * - 单班工时 = 结束时间 - 开始时间（单位小时）；休息(REST)计 0。
 * - 跨天班次（如 22:00-06:00，end <= start）视为跨零点，结束时间加 24 小时后计算实际时长。
 * - 零长度班次（start === end 且非跨天）计 0。
 * - 月度工时按“换班后实际归属”的班次逐人按月汇总，小时保留两位小数。
 * - 时薪 = 月薪 ÷ 月标准工时(174)；当月估算工资 = 时薪 × 当月实际工时。
 */

/** 月标准工时（按 21.75 天 × 8 小时约定取整为 174） */
export const MONTHLY_STANDARD_HOURS = 174;

/** 一天的毫秒数，用于跨零点补偿 */
const DAY_MS = 24 * 3_600_000;

export interface ShiftDuration {
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm:ss
  endTime: string; // HH:mm:ss
  shiftType: string;
}

/** 保留两位小数（四舍五入），返回 number */
export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** 从 YYYY-MM-DD 提取 YYYY-MM */
export function toMonth(date: string): string {
  return date.slice(0, 7);
}

/**
 * 计算某自然月的日期区间 [start, nextStart)，恰好覆盖该月首日至末日，不偏移不截断。
 * 返回半开区间：start = 当月 01 日，nextStart = 下月 01 日（用于 date >= start AND date < nextStart）。
 */
export function monthRange(month: string): { start: string; nextStart: string } {
  const [y, m] = month.split('-').map(Number);
  const start = `${month}-01`;
  const nextStart = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  return { start, nextStart };
}

/**
 * 单个班次的工时（小时）。
 * - REST 休息计 0。
 * - 跨天（结束 <= 开始）：结束时间加 24 小时，按实际时长计算。
 * - 零长度或非法时间：计 0。
 */
export function shiftHours(shift: ShiftDuration): number {
  if (shift.shiftType === 'REST') return 0;
  const start = new Date(`${shift.date}T${shift.startTime}`).getTime();
  let end = new Date(`${shift.date}T${shift.endTime}`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  // 跨零点：结束时间不晚于开始时间，视为次日结束，补一天
  if (end < start) end += DAY_MS;
  const diff = end - start;
  if (diff <= 0) return 0; // 零长度班次
  return diff / 3_600_000;
}

/** 按 YYYY-MM 汇总一组班次的总工时（保留两位小数）。 */
export function sumMonthHours(shifts: ShiftDuration[]): number {
  const total = shifts.reduce((acc, shift) => acc + shiftHours(shift), 0);
  return round2(total);
}

/** 时薪 = 月薪 ÷ 月标准工时。月薪非正时返回 0。 */
export function hourlyRate(monthlySalary: number, standardHours: number = MONTHLY_STANDARD_HOURS): number {
  if (!monthlySalary || monthlySalary <= 0 || standardHours <= 0) return 0;
  return round2(monthlySalary / standardHours);
}

/** 当月估算工资 = 时薪 × 实际工时（保留两位小数）。 */
export function estimatedWage(monthlySalary: number, actualHours: number, standardHours: number = MONTHLY_STANDARD_HOURS): number {
  const rate = hourlyRate(monthlySalary, standardHours);
  return round2(rate * actualHours);
}
