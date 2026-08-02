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

export function fetchSwapRequests(params = {}) {
  return request.get('/shifts/swaps', { params });
}

export function createSwapRequest(data: { requesterShiftId: number; targetShiftId: number }) {
  return request.post('/shifts/swaps', data);
}

export function confirmSwapRequest(id: number) {
  return request.post(`/shifts/swaps/${id}/confirm`);
}

export function rejectSwapRequest(id: number, reason?: string) {
  return request.post(`/shifts/swaps/${id}/reject`, { reason });
}

export function approveSwapRequest(id: number) {
  return request.post(`/shifts/swaps/${id}/approve`);
}

export function rejectSwapRequestByApprover(id: number, reason?: string) {
  return request.post(`/shifts/swaps/${id}/reject-approver`, { reason });
}

export function withdrawSwapRequest(id: number) {
  return request.post(`/shifts/swaps/${id}/withdraw`);
}

export function fetchSwapTodos() {
  return request.get('/shifts/swaps/todos');
}

export function fetchSwapTimeline(id: number) {
  return request.get(`/shifts/swaps/${id}/timeline`);
}

export function fetchWorkHoursSummary(params: Record<string, unknown> = {}) {
  return request.get('/shifts/work-hours/summary', { params });
}
