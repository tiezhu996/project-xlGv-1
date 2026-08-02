import type { NextFunction, Request, Response } from 'express';
import * as swapService from '../services/shift-swap.service.js';
import { created, success } from '../utils/response.js';
import type { AuthUser } from '../types/request.js';

const ip = (req: Request) => req.ip ?? 'unknown';
const actor = (req: Request) => req.user as AuthUser;

export async function index(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await swapService.listSwapRequests(req.query, req.user));
  } catch (error) {
    next(error);
  }
}

export async function todos(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await swapService.listSwapTodos(req.user));
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await swapService.createSwapRequest(
      {
        requesterShiftId: Number(req.body.requesterShiftId),
        targetShiftId: Number(req.body.targetShiftId),
        reason: req.body.reason
      },
      actor(req),
      ip(req)
    );
    created(res, result);
  } catch (error) {
    next(error);
  }
}

export async function confirm(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await swapService.confirmSwapRequest(Number(req.params.id), actor(req), ip(req)));
  } catch (error) {
    next(error);
  }
}

export async function reject(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await swapService.rejectSwapRequest(Number(req.params.id), actor(req), ip(req), req.body?.remark));
  } catch (error) {
    next(error);
  }
}

export async function withdraw(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await swapService.withdrawSwapRequest(Number(req.params.id), actor(req), ip(req)));
  } catch (error) {
    next(error);
  }
}

export async function approve(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await swapService.approveSwapRequest(Number(req.params.id), actor(req), ip(req), req.body?.remark));
  } catch (error) {
    next(error);
  }
}
