import { request } from '@/utils/request';

export interface WorktimeQuery {
  storeId?: number;
  employeeId?: number;
  month?: string;
}

export function fetchMonthlyWorktime(params: WorktimeQuery = {}) {
  return request.get('/worktime/monthly', { params });
}
