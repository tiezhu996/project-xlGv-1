import { Router } from 'express';
import * as controller from '../controllers/operations.controller.js';

export const operationsRoutes = Router();

operationsRoutes.get('/todos', controller.todos);
operationsRoutes.get('/work-hours', controller.workHours);
