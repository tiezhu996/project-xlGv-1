import type { NextFunction, Request, Response } from 'express';
import * as swapService from '../services/shift-swap.service.js';
import { created, success } from '../utils/response.js';

export async function index(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await swapService.listSwapRequests(req.query, req.user!));
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    const record = await swapService.createSwapRequest(
      { requesterShiftId: Number(req.body.requesterShiftId), targetShiftId: Number(req.body.targetShiftId) },
      req.user!,
      req.ip ?? 'unknown'
    );
    created(res, record);
  } catch (error) {
    next(error);
  }
}

export async function confirm(req: Request, res: Response, next: NextFunction) {
  try {
    success(
      res,
      await swapService.respondSwapRequest(Number(req.params.id), 'CONFIRM', req.user!, req.ip ?? 'unknown')
    );
  } catch (error) {
    next(error);
  }
}

export async function reject(req: Request, res: Response, next: NextFunction) {
  try {
    success(
      res,
      await swapService.respondSwapRequest(
        Number(req.params.id),
        'REJECT',
        req.user!,
        req.ip ?? 'unknown',
        req.body?.reason
      )
    );
  } catch (error) {
    next(error);
  }
}

export async function approve(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await swapService.approveSwapRequest(Number(req.params.id), req.user!, req.ip ?? 'unknown'));
  } catch (error) {
    next(error);
  }
}

export async function rejectByApprover(req: Request, res: Response, next: NextFunction) {
  try {
    success(
      res,
      await swapService.rejectByApprover(
        Number(req.params.id),
        req.user!,
        req.ip ?? 'unknown',
        req.body?.reason
      )
    );
  } catch (error) {
    next(error);
  }
}

export async function withdraw(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await swapService.withdrawSwapRequest(Number(req.params.id), req.user!, req.ip ?? 'unknown'));
  } catch (error) {
    next(error);
  }
}
