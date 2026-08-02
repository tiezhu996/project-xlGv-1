import { ShiftType } from '../constants/enums.js';

export const STANDARD_MONTHLY_HOURS = 174;

export interface WorkShiftInput {
  id: number;
  employeeId: number;
  date: string;
  shiftType: string;
  startTime: string;
  endTime: string;
}

export interface EmployeeWageInput {
  id: number;
  name: string;
  employeeNo: string;
  storeId: number | null;
  salary: number | string;
}

export interface MonthlyWorkHours {
  employeeId: number;
  employeeName: string;
  employeeNo: string;
  storeId: number | null;
  totalHours: number;
  shiftCount: number;
  restCount: number;
}

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function calcShiftDurationHours(shift: Pick<WorkShiftInput, 'shiftType' | 'startTime' | 'endTime'>): number {
  if (shift.shiftType === ShiftType.REST) return 0;
  const start = toMinutes(shift.startTime);
  const end = toMinutes(shift.endTime);
  let minutes = end - start;
  if (minutes < 0) minutes += 24 * 60;
  return round2(minutes / 60);
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * 计算某自然月的首日与末日（含），返回 YYYY-MM-DD 字符串。
 * 全程使用整数/字符串运算，避免本地时区与 UTC 转换造成的日期偏移。
 * 未传 month 时使用当前月。
 */
export function monthRange(month?: string, now: Date = new Date()): { start: string; end: string } {
  let year: number;
  let monthIndex: number; // zero-based
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split('-').map(Number);
    year = y;
    monthIndex = m - 1;
  } else {
    year = now.getFullYear();
    monthIndex = now.getMonth();
  }
  // Date.UTC 仅用于求当月天数（28/29/30/31），读取也用 UTC，保证首末日不偏移
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const mm = String(monthIndex + 1).padStart(2, '0');
  const start = `${year}-${mm}-01`;
  const end = `${year}-${mm}-${String(lastDay).padStart(2, '0')}`;
  return { start, end };
}

export function calcHourlyRate(monthlySalary: number, standardHours: number = STANDARD_MONTHLY_HOURS): number {
  if (!standardHours || standardHours <= 0) return 0;
  return round2(monthlySalary / standardHours);
}

export function aggregateMonthlyWorkHours(
  shifts: WorkShiftInput[],
  employees: EmployeeWageInput[]
): MonthlyWorkHours[] {
  const employeeMap = new Map(employees.map((employee) => [employee.id, employee]));
  const bucket = new Map<number, { totalMinutes: number; shiftCount: number; restCount: number }>();

  for (const shift of shifts) {
    const entry = bucket.get(shift.employeeId) ?? { totalMinutes: 0, shiftCount: 0, restCount: 0 };
    if (shift.shiftType === ShiftType.REST) {
      entry.restCount += 1;
    } else {
      const start = toMinutes(shift.startTime);
      const end = toMinutes(shift.endTime);
      let minutes = end - start;
      if (minutes < 0) minutes += 24 * 60;
      entry.totalMinutes += minutes;
      entry.shiftCount += 1;
    }
    bucket.set(shift.employeeId, entry);
  }

  const result: MonthlyWorkHours[] = [];
  for (const employee of employees) {
    const entry = bucket.get(employee.id);
    result.push({
      employeeId: employee.id,
      employeeName: employee.name,
      employeeNo: employee.employeeNo,
      storeId: employee.storeId,
      totalHours: round2((entry?.totalMinutes ?? 0) / 60),
      shiftCount: entry?.shiftCount ?? 0,
      restCount: entry?.restCount ?? 0
    });
  }
  return result.sort((a, b) => b.totalHours - a.totalHours);
}

export interface SalaryEstimate extends MonthlyWorkHours {
  monthlySalary: number;
  hourlyRate: number;
  estimatedSalary: number;
}

export function estimateMonthlySalaries(
  shifts: WorkShiftInput[],
  employees: EmployeeWageInput[],
  standardHours: number = STANDARD_MONTHLY_HOURS
): SalaryEstimate[] {
  const workHours = aggregateMonthlyWorkHours(shifts, employees);
  return workHours.map((entry) => {
    const employee = employees.find((item) => item.id === entry.employeeId);
    const monthlySalary = round2(Number(employee?.salary ?? 0));
    const hourlyRate = calcHourlyRate(monthlySalary, standardHours);
    return {
      ...entry,
      monthlySalary,
      hourlyRate,
      estimatedSalary: round2(hourlyRate * entry.totalHours)
    };
  });
}
