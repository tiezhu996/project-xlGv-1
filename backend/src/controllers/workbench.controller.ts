import type { NextFunction, Request, Response } from 'express';
import { getSwapTodos, getWorkHoursSummary, getSwapTimeline } from '../services/workbench.service.js';
import { success } from '../utils/response.js';

export async function todos(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await getSwapTodos(req.user!));
  } catch (error) {
    next(error);
  }
}

export async function workHours(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await getWorkHoursSummary(req.query, req.user));
  } catch (error) {
    next(error);
  }
}

export async function swapTimeline(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await getSwapTimeline(Number(req.params.id), req.user!));
  } catch (error) {
    next(error);
  }
}
