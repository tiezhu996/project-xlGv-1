import { Op, type WhereOptions } from 'sequelize';
import { UserRole } from '../constants/enums.js';
import type { AuthUser } from '../types/request.js';

export function storeScope(user?: AuthUser): WhereOptions {
  if (!user || user.role === UserRole.OWNER) return {};
  if (user.role === UserRole.MANAGER && user.storeId) return { storeId: user.storeId };
  if (user.role === UserRole.EMPLOYEE) return { [Op.or]: [{ storeId: user.storeId }, { id: user.employeeId }] };
  return {};
}

export function directStoreScope(user?: AuthUser): WhereOptions {
  if (!user || user.role === UserRole.OWNER) return {};
  if (user.storeId) return { id: user.storeId };
  return {};
}

/**
 * 工时统计专用的班次数据范围（作用于 Shift 模型）：
 * - EMPLOYEE：仅本人班次（employeeId === 本人）；
 * - MANAGER：仅本店班次（storeId === 本店）；
 * - OWNER：全部。
 * 与通用 storeScope 不同——storeScope 的 EMPLOYEE 分支面向 Employee 模型（用 id 匹配员工），
 * 直接套用到 Shift 会把 storeId 当作“整店”匹配，导致员工看到本店所有人的班次。
 * 未绑定员工/门店时返回不匹配任何记录的条件，避免越权。
 */
export function worktimeShiftScope(user?: AuthUser): WhereOptions {
  if (!user) return { id: -1 };
  if (user.role === UserRole.OWNER) return {};
  if (user.role === UserRole.MANAGER) return user.storeId ? { storeId: user.storeId } : { id: -1 };
  if (user.role === UserRole.EMPLOYEE) return user.employeeId ? { employeeId: user.employeeId } : { id: -1 };
  return { id: -1 };
}
