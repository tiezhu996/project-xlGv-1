import { Router } from 'express';
import * as controller from '../controllers/shift-swap.controller.js';
import { UserRole } from '../constants/enums.js';
import { requireRoles } from '../middlewares/rbac.middleware.js';
import { requireFields } from '../middlewares/validator.middleware.js';

export const shiftSwapRoutes = Router();

// 列表：按数据范围过滤（OWNER 全部 / MANAGER 本店 / EMPLOYEE 与本人相关）
shiftSwapRoutes.get('/', controller.index);

// 待办：按角色聚合（员工=待自己确认 / 店长=本店待审批 / 老板=全部）
shiftSwapRoutes.get('/todos', controller.todos);

// 发起换班：任意登录员工，服务层校验“本人未来未开始班次 + 同店同事”
shiftSwapRoutes.post('/', requireFields(['requesterShiftId', 'targetShiftId']), controller.create);

// 对方确认 / 拒绝：服务层校验仅目标员工（或审批人拒绝 PEER_CONFIRMED）
shiftSwapRoutes.post('/:id/confirm', controller.confirm);
shiftSwapRoutes.post('/:id/reject', controller.reject);

// 发起人撤回：仅限待确认申请
shiftSwapRoutes.post('/:id/withdraw', controller.withdraw);

// 审批：本店店长或老板
shiftSwapRoutes.post('/:id/approve', requireRoles([UserRole.OWNER, UserRole.MANAGER]), controller.approve);
