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
    const data = await swapService.createSwapRequest(req.body, req.user!, req.ip ?? 'unknown');
    created(res, data);
  } catch (error) {
    next(error);
  }
}

export async function confirm(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await swapService.confirmSwapRequest(Number(req.params.id), req.body, req.user!, req.ip ?? 'unknown'));
  } catch (error) {
    next(error);
  }
}

export async function reject(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await swapService.rejectSwapRequest(Number(req.params.id), req.body, req.user!, req.ip ?? 'unknown'));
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

export async function approve(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await swapService.approveSwapRequest(Number(req.params.id), req.body, req.user!, req.ip ?? 'unknown'));
  } catch (error) {
    next(error);
  }
}
