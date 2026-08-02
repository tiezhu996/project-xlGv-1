import type { NextFunction, Request, Response } from 'express';
import { getMonthlyWorktime } from '../services/worktime.service.js';
import { success } from '../utils/response.js';

export async function monthly(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await getMonthlyWorktime(
      {
        storeId: req.query.storeId ? Number(req.query.storeId) : undefined,
        employeeId: req.query.employeeId ? Number(req.query.employeeId) : undefined,
        month: req.query.month ? String(req.query.month) : undefined
      },
      req.user
    );
    success(res, result);
  } catch (error) {
    next(error);
  }
}
