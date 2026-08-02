import type { NextFunction, Request, Response } from 'express';
import * as operationsService from '../services/operations.service.js';
import { success } from '../utils/response.js';

export async function todos(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await operationsService.getSwapTodos(req.user!));
  } catch (error) {
    next(error);
  }
}

export async function workHours(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await operationsService.getMonthlyWorkHours(req.query as Record<string, string>, req.user!));
  } catch (error) {
    next(error);
  }
}
