import type { Shift } from './shift';
import type { ShiftSwapStatusValue } from '@/constants/enums';

export interface SwapEmployee {
  id: number;
  name: string;
  employeeNo: string;
}

export interface ShiftSwapRequest {
  id: number;
  requesterShiftId: number;
  targetShiftId: number;
  requesterId: number;
  targetEmployeeId: number;
  storeId: number;
  status: ShiftSwapStatusValue;
  idempotencyKey: string;
  peerConfirmedAt: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  withdrawnAt: string | null;
  approverId: number | null;
  rejectReason: string | null;
  createdAt: string;
  updatedAt: string;
  requesterShift?: Shift;
  targetShift?: Shift;
  requester?: SwapEmployee;
  targetEmployee?: SwapEmployee;
}

export interface SwapTodoItem {
  id: number;
  status: ShiftSwapStatusValue;
  requesterId: number;
  targetEmployeeId: number;
  storeId: number;
  requesterShiftId: number;
  targetShiftId: number;
  createdAt: string;
  requester?: SwapEmployee | null;
  targetEmployee?: SwapEmployee | null;
  requesterShift?: { date: string; startTime: string; endTime: string; shiftType: string } | null;
  targetShift?: { date: string; startTime: string; endTime: string; shiftType: string } | null;
}

export interface WorkHoursRow {
  employeeId: number;
  employeeName: string;
  employeeNo: string;
  storeId: number | null;
  totalHours: number;
  shiftCount: number;
  restCount: number;
  monthlySalary: number;
  hourlyRate: number;
  estimatedSalary: number;
}

export interface WorkHoursSummary {
  month: string;
  range: { start: string; end: string };
  list: WorkHoursRow[];
  summary: {
    employeeCount: number;
    totalHours: number;
    totalEstimatedPayout: number;
  };
}

export interface SwapTimelineEvent {
  action: string;
  label: string;
  operator: { id: number; username: string } | null;
  timestamp: string;
  note: string | null;
}
