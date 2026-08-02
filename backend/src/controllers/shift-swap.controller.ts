import type { NextFunction, Request, Response } from 'express';
import * as swapService from '../services/shift-swap.service.js';
import { success } from '../utils/response.js';

const DECIDE_ACTIONS = new Set(['confirm', 'reject']);
const APPROVE_ACTIONS = new Set(['approve', 'reject']);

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
    const { request, idempotent } = await swapService.createSwapRequest(req.user, req.body, req.ip ?? 'unknown');
    if (idempotent) {
      success(res, request, '已存在相同的进行中申请');
    } else {
      res.status(201).json({ code: 201, message: 'created', data: request });
    }
  } catch (error) {
    next(error);
  }
}

export async function peerDecision(req: Request, res: Response, next: NextFunction) {
  try {
    const action = String(req.body.action ?? '');
    if (!DECIDE_ACTIONS.has(action)) throw Object.assign(new Error('action 仅支持 confirm/reject'), { status: 400 });
    success(res, await swapService.peerDecideSwapRequest(req.user, Number(req.params.id), action as 'confirm' | 'reject'));
  } catch (error) {
    next(error);
  }
}

export async function approval(req: Request, res: Response, next: NextFunction) {
  try {
    const action = String(req.body.action ?? '');
    if (!APPROVE_ACTIONS.has(action)) throw Object.assign(new Error('action 仅支持 approve/reject'), { status: 400 });
    success(res, await swapService.approveSwapRequest(req.user, Number(req.params.id), action as 'approve' | 'reject', req.ip ?? 'unknown'));
  } catch (error) {
    next(error);
  }
}

export async function withdraw(req: Request, res: Response, next: NextFunction) {
  try {
    success(res, await swapService.withdrawSwapRequest(req.user, Number(req.params.id)));
  } catch (error) {
    next(error);
  }
}
