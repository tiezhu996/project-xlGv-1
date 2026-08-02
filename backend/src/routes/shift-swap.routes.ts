import { Router } from 'express';
import * as controller from '../controllers/shift-swap.controller.js';
import { UserRole } from '../constants/enums.js';
import { requireRoles } from '../middlewares/rbac.middleware.js';
import { requireFields } from '../middlewares/validator.middleware.js';

export const shiftSwapRoutes = Router();

shiftSwapRoutes.get('/', controller.index);
shiftSwapRoutes.post('/', requireFields(['requesterShiftId', 'targetShiftId']), controller.create);
shiftSwapRoutes.post('/:id/confirm', controller.confirm);
shiftSwapRoutes.post('/:id/reject', controller.reject);
shiftSwapRoutes.post('/:id/withdraw', controller.withdraw);
shiftSwapRoutes.post('/:id/approve', requireRoles([UserRole.OWNER, UserRole.MANAGER]), controller.approve);
