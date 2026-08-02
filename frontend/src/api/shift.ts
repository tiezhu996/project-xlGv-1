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

// 换班申请闭环
export function fetchSwapRequests(params = {}) {
  return request.get('/shift-swaps', { params });
}

export function fetchSwapTodos() {
  return request.get('/shift-swaps/todos');
}

export function createSwapRequest(data: { requesterShiftId: number; targetShiftId: number; reason?: string }) {
  return request.post('/shift-swaps', data);
}

export function confirmSwapRequest(id: number) {
  return request.post(`/shift-swaps/${id}/confirm`);
}

export function rejectSwapRequest(id: number, remark?: string) {
  return request.post(`/shift-swaps/${id}/reject`, { remark });
}

export function withdrawSwapRequest(id: number) {
  return request.post(`/shift-swaps/${id}/withdraw`);
}

export function approveSwapRequest(id: number, remark?: string) {
  return request.post(`/shift-swaps/${id}/approve`, { remark });
}
