import { SHIFT_SWAP_TRANSITIONS, ShiftSwapStatus, type ShiftSwapStatusValue } from '../constants/enums.js';

export interface ShiftLike {
  id: number;
  employeeId: number;
  storeId: number;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm:ss
  endTime: string; // HH:mm:ss
}

export type SwapAction = keyof typeof SHIFT_SWAP_TRANSITIONS;

/** 判断某状态是否为终态（不可再流转） */
export function isTerminal(status: ShiftSwapStatusValue): boolean {
  return (
    status === ShiftSwapStatus.APPROVED ||
    status === ShiftSwapStatus.REJECTED ||
    status === ShiftSwapStatus.WITHDRAWN
  );
}

/** 校验状态流转是否被允许，返回目标状态；非法流转抛错 */
export function nextStatus(action: SwapAction, current: ShiftSwapStatusValue): ShiftSwapStatusValue {
  const rule = SHIFT_SWAP_TRANSITIONS[action];
  if (current !== rule.from) {
    throw Object.assign(new Error(`当前状态为 ${current}，不允许执行该操作`), { status: 409 });
  }
  return rule.to;
}

/** 将日期与时间组合为可比较的时间戳（毫秒） */
export function toTimestamp(date: string, time: string): number {
  return new Date(`${date}T${time}`).getTime();
}

/** 班次是否属于“未来未开始”：开始时间晚于参考时间 */
export function isFutureUnstarted(shift: ShiftLike, now: Date = new Date()): boolean {
  return toTimestamp(shift.date, shift.startTime) > now.getTime();
}

/** 两个班次是否时间冲突：同一天且时间区间有重叠（零长度班次如休息不算冲突） */
export function isOverlapping(a: ShiftLike, b: ShiftLike): boolean {
  if (a.date !== b.date) return false;
  const aStart = toTimestamp(a.date, a.startTime);
  const aEnd = toTimestamp(a.date, a.endTime);
  const bStart = toTimestamp(b.date, b.startTime);
  const bEnd = toTimestamp(b.date, b.endTime);
  if (aStart >= aEnd || bStart >= bEnd) return false; // 休息/零长度班次不产生冲突
  return aStart < bEnd && bStart < aEnd;
}

/**
 * 交换后冲突检测：交换会互换两班次的员工归属。
 * - requesterEmployee 将接手 targetShift（放弃 requesterShift）
 * - targetEmployee 将接手 requesterShift（放弃 targetShift）
 * others 为两名员工除这两个待换班次以外的全部班次。
 * 返回冲突的班次描述数组（空数组表示无冲突）。
 */
export function detectSwapConflicts(
  requesterShift: ShiftLike,
  targetShift: ShiftLike,
  others: ShiftLike[]
): string[] {
  const conflicts: string[] = [];
  const requesterEmployeeId = requesterShift.employeeId;
  const targetEmployeeId = targetShift.employeeId;

  for (const shift of others) {
    if (shift.id === requesterShift.id || shift.id === targetShift.id) continue;
    // requesterEmployee 接手 targetShift，与其原有班次比对
    if (shift.employeeId === requesterEmployeeId && isOverlapping(targetShift, shift)) {
      conflicts.push(`员工 ${requesterEmployeeId} 在 ${shift.date} 已有班次与换入班次冲突`);
    }
    // targetEmployee 接手 requesterShift，与其原有班次比对
    if (shift.employeeId === targetEmployeeId && isOverlapping(requesterShift, shift)) {
      conflicts.push(`员工 ${targetEmployeeId} 在 ${shift.date} 已有班次与换入班次冲突`);
    }
  }
  return conflicts;
}
