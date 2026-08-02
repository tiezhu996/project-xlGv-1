import { request } from '@/utils/request';

export function fetchSwapTodos() {
  return request.get('/operations/todos');
}

export function fetchMonthlyWorkHours(params: Record<string, unknown> = {}) {
  return request.get('/operations/work-hours', { params });
}
