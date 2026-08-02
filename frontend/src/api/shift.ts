import { request } from '@/utils/request';

export function fetchShifts(params = {}) {
  return request.get('/shifts', { params });
}

export function createShift(data: Record<string, unknown>) {
  return request.post('/shifts', data);
}

export function autoGenerateShifts(data: { storeId: number; date: string }) {
  return request.post('/shifts/auto-generate', data);
}

export function fetchShiftSwaps(params = {}) {
  return request.get('/shift-swaps', { params });
}

export function fetchShiftSwapTodos() {
  return request.get('/shift-swaps/todos');
}

export function fetchWorkHours(params = {}) {
  return request.get('/shifts/work-hours', { params });
}

export function createShiftSwap(data: { requesterShiftId: number; targetShiftId: number; reason?: string }) {
  return request.post('/shift-swaps', data);
}

export function peerDecideShiftSwap(id: number, action: 'confirm' | 'reject') {
  return request.post(`/shift-swaps/${id}/peer-decision`, { action });
}

export function approveShiftSwap(id: number, action: 'approve' | 'reject') {
  return request.post(`/shift-swaps/${id}/approval`, { action });
}

export function withdrawShiftSwap(id: number) {
  return request.post(`/shift-swaps/${id}/withdraw`);
}
