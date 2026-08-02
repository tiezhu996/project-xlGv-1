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

export function fetchSwapRequests(params: Record<string, unknown> = {}) {
  return request.get('/shift-swaps', { params });
}

export function createSwapRequest(data: { requesterShiftId: number; targetShiftId: number }) {
  return request.post('/shift-swaps', data);
}

export function confirmSwapRequest(id: number, data: { note?: string } = {}) {
  return request.post(`/shift-swaps/${id}/confirm`, data);
}

export function rejectSwapRequest(id: number, data: { rejectReason?: string }) {
  return request.post(`/shift-swaps/${id}/reject`, data);
}

export function withdrawSwapRequest(id: number) {
  return request.post(`/shift-swaps/${id}/withdraw`);
}

export function approveSwapRequest(id: number, data: { note?: string } = {}) {
  return request.post(`/shift-swaps/${id}/approve`, data);
}
