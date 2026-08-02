import { Router } from 'express';
import * as controller from '../controllers/shift.controller.js';
import * as swapController from '../controllers/shift-swap.controller.js';
import * as workbenchController from '../controllers/workbench.controller.js';
import { UserRole } from '../constants/enums.js';
import { auditMiddleware } from '../middlewares/audit.middleware.js';
import { requireRoles } from '../middlewares/rbac.middleware.js';
import { requireFields } from '../middlewares/validator.middleware.js';

export const shiftRoutes = Router();

shiftRoutes.get('/', controller.index);
shiftRoutes.post('/', requireRoles([UserRole.OWNER, UserRole.MANAGER]), requireFields(['employeeId', 'date', 'shiftType', 'startTime', 'endTime', 'storeId']), auditMiddleware('CREATE_SHIFT', 'shifts'), controller.create);
shiftRoutes.post('/auto-generate', requireRoles([UserRole.OWNER, UserRole.MANAGER]), requireFields(['storeId', 'date']), auditMiddleware('AUTO_GENERATE_SHIFT', 'shifts'), controller.autoGenerate);
shiftRoutes.put('/:id', requireRoles([UserRole.OWNER, UserRole.MANAGER]), auditMiddleware('UPDATE_SHIFT', 'shifts'), controller.update);

shiftRoutes.get('/swaps', swapController.index);
shiftRoutes.post('/swaps', requireRoles([UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE]), requireFields(['requesterShiftId', 'targetShiftId']), swapController.create);
shiftRoutes.get('/swaps/todos', workbenchController.todos);
shiftRoutes.get('/swaps/:id/timeline', workbenchController.swapTimeline);
shiftRoutes.post('/swaps/:id/confirm', requireRoles([UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE]), swapController.confirm);
shiftRoutes.post('/swaps/:id/reject', requireRoles([UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE]), swapController.reject);
shiftRoutes.post('/swaps/:id/approve', requireRoles([UserRole.OWNER, UserRole.MANAGER]), swapController.approve);
shiftRoutes.post('/swaps/:id/reject-approver', requireRoles([UserRole.OWNER, UserRole.MANAGER]), swapController.rejectByApprover);
shiftRoutes.post('/swaps/:id/withdraw', requireRoles([UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE]), swapController.withdraw);

shiftRoutes.get('/work-hours/summary', workbenchController.workHours);
