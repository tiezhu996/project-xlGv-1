import type { ShiftType, ShiftSwapStatusValue } from '@/constants/enums';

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

export interface SwapEmployeeBrief {
  id: number;
  name: string;
  employeeNo: string;
}

export interface SwapShiftBrief {
  id: number;
  date: string;
  shiftType: keyof typeof ShiftType;
  startTime: string;
  endTime: string;
  employeeId: number;
}

export interface ShiftSwapRequest {
  id: number;
  requesterEmployeeId: number;
  requesterShiftId: number;
  targetEmployeeId: number;
  targetShiftId: number;
  storeId: number;
  status: ShiftSwapStatusValue;
  reason: string | null;
  decisionRemark: string | null;
  peerDecisionAt: string | null;
  approvedAt: string | null;
  approverUserId: number | null;
  createdAt: string;
  requester?: SwapEmployeeBrief;
  target?: SwapEmployeeBrief;
  requesterShift?: SwapShiftBrief;
  targetShift?: SwapShiftBrief;
  approver?: {
    id: number;
    username: string;
    Employee?: { name: string };
  };
}

export interface WorktimeRow {
  employeeId: number;
  employeeName: string;
  employeeNo: string;
  storeId: number | null;
  storeName: string | null;
  month: string;
  salary: number;
  totalHours: number;
  shiftCount: number;
  hourlyRate: number;
  estimatedWage: number;
}

export interface WorktimeSummary {
  standardHours: number;
  list: WorktimeRow[];
  summary: {
    totalHours: number;
    estimatedWageExpense: number;
    peopleCount: number;
  };
}
