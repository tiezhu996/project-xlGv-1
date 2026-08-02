import { ShiftSwapStatus, type ShiftSwapStatusValue } from '../constants/enums.js';

export const TERMINAL_STATUSES: ReadonlySet<ShiftSwapStatusValue> = new Set([
  ShiftSwapStatus.APPROVED,
  ShiftSwapStatus.REJECTED,
  ShiftSwapStatus.WITHDRAWN
]);

const ALLOWED_TRANSITIONS: Readonly<Record<string, ShiftSwapStatusValue[]>> = {
  [ShiftSwapStatus.PENDING]: [ShiftSwapStatus.PEER_CONFIRMED, ShiftSwapStatus.REJECTED, ShiftSwapStatus.WITHDRAWN],
  [ShiftSwapStatus.PEER_CONFIRMED]: [ShiftSwapStatus.APPROVED, ShiftSwapStatus.REJECTED, ShiftSwapStatus.WITHDRAWN]
};

export function canTransition(from: ShiftSwapStatusValue, to: ShiftSwapStatusValue): boolean {
  if (from === to) return true;
  return Boolean(ALLOWED_TRANSITIONS[from]?.includes(to));
}

export function assertTransition(from: ShiftSwapStatusValue, to: ShiftSwapStatusValue): void {
  if (TERMINAL_STATUSES.has(from)) {
    throw Object.assign(new Error(`换班申请已处于终态（${from}），不可修改`), { status: 409 });
  }
  if (!canTransition(from, to)) {
    throw Object.assign(new Error(`非法状态流转：${from} → ${to}`), { status: 409 });
  }
}

export function isTerminal(status: ShiftSwapStatusValue): boolean {
  return TERMINAL_STATUSES.has(status);
}

export interface ShiftLike {
  id: number;
  employeeId: number;
  date: string;
  startTime: string;
  endTime: string;
  storeId: number;
}

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function isShiftFuture(shift: Pick<ShiftLike, 'date' | 'startTime'>, now: Date = new Date()): boolean {
  const start = new Date(`${shift.date}T${shift.startTime.length === 5 ? shift.startTime + ':00' : shift.startTime}`);
  return start.getTime() > now.getTime();
}

export function shiftsOverlap(a: Pick<ShiftLike, 'date' | 'startTime' | 'endTime'>, b: Pick<ShiftLike, 'date' | 'startTime' | 'endTime'>): boolean {
  if (a.date !== b.date) return false;
  const aStart = toMinutes(a.startTime);
  const aEnd = toMinutes(a.endTime);
  const bStart = toMinutes(b.startTime);
  const bEnd = toMinutes(b.endTime);
  return aStart < bEnd && bStart < aEnd;
}

export function hasConflict(
  candidate: Pick<ShiftLike, 'id' | 'date' | 'startTime' | 'endTime'>,
  existingShifts: Array<Pick<ShiftLike, 'id' | 'date' | 'startTime' | 'endTime'>>
): boolean {
  return existingShifts.some((s) => s.id !== candidate.id && shiftsOverlap(candidate, s));
}

export function buildIdempotencyKey(requesterId: number, requesterShiftId: number, targetShiftId: number): string {
  return `swap:${requesterId}:${requesterShiftId}:${targetShiftId}`;
}
