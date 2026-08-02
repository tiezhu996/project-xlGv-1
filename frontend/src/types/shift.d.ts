import type { ShiftType } from '@/constants/enums';
import type { ShiftSwapStatusValue } from '@/constants/enums';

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

export interface SwapEmployee {
  id: number;
  name: string;
  employeeNo: string;
}

export interface SwapUser {
  id: number;
  username: string;
}

export interface ShiftSwapRequest {
  id: number;
  requesterId: number;
  requesterShiftId: number;
  targetEmployeeId: number;
  targetShiftId: number;
  status: ShiftSwapStatusValue;
  rejectReason: string | null;
  confirmedBy: number | null;
  confirmedAt: string | null;
  confirmNote: string | null;
  rejectedBy: number | null;
  rejectedAt: string | null;
  withdrawnBy: number | null;
  withdrawnAt: string | null;
  approvedBy: number | null;
  approvedAt: string | null;
  approveNote: string | null;
  createdAt: string;
  updatedAt: string;
  requester?: SwapEmployee;
  targetEmployee?: SwapEmployee;
  requesterShift?: Shift;
  targetShift?: Shift;
  confirmer?: SwapUser;
  rejecter?: SwapUser;
  withdrawer?: SwapUser;
  approver?: SwapUser;
}

export interface WorkHoursRow {
  employeeId: number;
  employeeName: string;
  employeeNo: string;
  department: string;
  storeId: number | null;
  monthlySalary: number;
  hourlyWage: number;
  actualHours: number;
  shiftCount: number;
  restCount: number;
  estimatedSalary: number;
}

export interface WorkHoursSummary {
  employeeCount: number;
  totalHours: number;
  totalEstimatedSalary: number;
}

export interface WorkHoursReport {
  month: string;
  standardHours: number;
  rows: WorkHoursRow[];
  summary: WorkHoursSummary;
}

export interface SwapTodos {
  pendingConfirmation: ShiftSwapRequest[];
  pendingApproval: ShiftSwapRequest[];
  total: number;
}
