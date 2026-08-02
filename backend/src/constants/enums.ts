export const EmployeeStatus = {
  ON_PROBATION: 'ON_PROBATION',
  ACTIVE: 'ACTIVE',
  RESIGNED: 'RESIGNED'
} as const;

export const ShiftType = {
  MORNING: 'MORNING',
  AFTERNOON: 'AFTERNOON',
  NIGHT: 'NIGHT',
  REST: 'REST'
} as const;

export const TransactionType = {
  INCOME: 'INCOME',
  EXPENSE: 'EXPENSE'
} as const;

export const TransactionCategory = {
  SALARY: 'SALARY',
  PURCHASE: 'PURCHASE',
  RENT: 'RENT',
  UTILITY: 'UTILITY',
  SALES: 'SALES',
  OTHER: 'OTHER'
} as const;

export const UserRole = {
  OWNER: 'OWNER',
  MANAGER: 'MANAGER',
  EMPLOYEE: 'EMPLOYEE'
} as const;

export const ShiftSwapStatus = {
  PENDING: 'PENDING',
  PEER_CONFIRMED: 'PEER_CONFIRMED',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  WITHDRAWN: 'WITHDRAWN'
} as const;

/** 终态：不可再流转 */
export const SHIFT_SWAP_TERMINAL_STATUSES = [
  ShiftSwapStatus.APPROVED,
  ShiftSwapStatus.REJECTED,
  ShiftSwapStatus.WITHDRAWN
] as const;

/** 允许的状态流转（动作 -> [来源状态, 目标状态]） */
export const SHIFT_SWAP_TRANSITIONS = {
  CONFIRM: { from: ShiftSwapStatus.PENDING, to: ShiftSwapStatus.PEER_CONFIRMED },
  REJECT_BY_PEER: { from: ShiftSwapStatus.PENDING, to: ShiftSwapStatus.REJECTED },
  WITHDRAW: { from: ShiftSwapStatus.PENDING, to: ShiftSwapStatus.WITHDRAWN },
  APPROVE: { from: ShiftSwapStatus.PEER_CONFIRMED, to: ShiftSwapStatus.APPROVED },
  REJECT_BY_APPROVER: { from: ShiftSwapStatus.PEER_CONFIRMED, to: ShiftSwapStatus.REJECTED }
} as const;

export type EmployeeStatusValue = (typeof EmployeeStatus)[keyof typeof EmployeeStatus];
export type ShiftTypeValue = (typeof ShiftType)[keyof typeof ShiftType];
export type TransactionTypeValue = (typeof TransactionType)[keyof typeof TransactionType];
export type TransactionCategoryValue = (typeof TransactionCategory)[keyof typeof TransactionCategory];
export type UserRoleValue = (typeof UserRole)[keyof typeof UserRole];
export type ShiftSwapStatusValue = (typeof ShiftSwapStatus)[keyof typeof ShiftSwapStatus];
