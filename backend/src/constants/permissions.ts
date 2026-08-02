import { UserRole } from './enums.js';

export const permissions = {
  employees: {
    read: [UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE],
    create: [UserRole.OWNER, UserRole.MANAGER],
    update: [UserRole.OWNER, UserRole.MANAGER],
    delete: [UserRole.OWNER]
  },
  shifts: {
    read: [UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE],
    create: [UserRole.OWNER, UserRole.MANAGER],
    update: [UserRole.OWNER, UserRole.MANAGER],
    delete: [UserRole.OWNER]
  },
  shiftSwaps: {
    read: [UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE],
    // 发起/确认/拒绝/撤回：任意登录员工，具体主体由服务层按归属校验
    create: [UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE],
    // 审批：本店店长或老板
    approve: [UserRole.OWNER, UserRole.MANAGER]
  },
  transactions: {
    read: [UserRole.OWNER, UserRole.MANAGER],
    create: [UserRole.OWNER, UserRole.MANAGER],
    update: [UserRole.OWNER],
    delete: [UserRole.OWNER]
  },
  stores: {
    read: [UserRole.OWNER, UserRole.MANAGER],
    create: [UserRole.OWNER],
    update: [UserRole.OWNER, UserRole.MANAGER],
    delete: [UserRole.OWNER]
  }
} as const;
