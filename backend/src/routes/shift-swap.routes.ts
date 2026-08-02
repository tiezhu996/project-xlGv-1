import { Router } from 'express';
import * as controller from '../controllers/shift-swap.controller.js';
import { UserRole } from '../constants/enums.js';
import { auditMiddleware } from '../middlewares/audit.middleware.js';
import { requireRoles } from '../middlewares/rbac.middleware.js';
import { requireFields } from '../middlewares/validator.middleware.js';

export const shiftSwapRoutes = Router();

shiftSwapRoutes.get('/', controller.index);
shiftSwapRoutes.get('/todos', controller.todos);
shiftSwapRoutes.post('/', requireFields(['requesterShiftId', 'targetShiftId']), auditMiddleware('CREATE_SHIFT_SWAP', 'shift_swap_requests'), controller.create);
shiftSwapRoutes.post('/:id/peer-decision', requireFields(['action']), auditMiddleware('PEER_DECIDE_SHIFT_SWAP', 'shift_swap_requests'), controller.peerDecision);
shiftSwapRoutes.post(
  '/:id/approval',
  requireRoles([UserRole.OWNER, UserRole.MANAGER]),
  requireFields(['action']),
  auditMiddleware('APPROVE_SHIFT_SWAP', 'shift_swap_requests'),
  controller.approval
);
shiftSwapRoutes.post('/:id/withdraw', auditMiddleware('WITHDRAW_SHIFT_SWAP', 'shift_swap_requests'), controller.withdraw);
