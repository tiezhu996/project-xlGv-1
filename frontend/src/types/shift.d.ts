import type { ShiftType, ShiftSwapStatus } from '@/constants/enums';

export interface Shift {
  id: number;
  employeeId: number;
  employee?: { name: string; employeeNo: string };
  date: string;
  shiftType: keyof typeof ShiftType;
  startTime: string;
  endTime: string;
  storeId: number;
  status: 'PENDING' | 'CONFIRMED' | 'CHECKED_IN';
}

export type ShiftSwapStatusValue = (typeof ShiftSwapStatus)[keyof typeof ShiftSwapStatus];

export interface ShiftSwapRequest {
  id: number;
  requesterId: number;
  requesterShiftId: number;
  targetEmployeeId: number;
  targetShiftId: number;
  storeId: number;
  reason: string;
  status: ShiftSwapStatusValue;
  requester?: { id: number; name: string; employeeNo: string };
  targetEmployee?: { id: number; name: string; employeeNo: string };
  requesterShift?: Shift;
  targetShift?: Shift;
  store?: { id: number; name: string };
  confirmer?: { id: number; username: string } | null;
  approver?: { id: number; username: string } | null;
  confirmedAt?: string | null;
  approvedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  actions?: string[];
}

export interface WorkHoursRow {
  employeeId: number;
  name: string;
  employeeNo: string;
  storeId: number | null;
  storeName: string;
  hours: number;
  salary: number;
  hourlyRate: number;
  estimatedWage: number;
}

export interface WorkHoursResult {
  month: string;
  standardHours: number;
  list: WorkHoursRow[];
  totals: { hours: number; estimatedWage: number };
}
