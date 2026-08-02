import { defineStore } from 'pinia';
import {
  fetchSwapRequests,
  createSwapRequest,
  confirmSwapRequest,
  rejectSwapRequest,
  approveSwapRequest,
  rejectSwapRequestByApprover,
  withdrawSwapRequest
} from '@/api/shift';
import type { ShiftSwapRequest } from '@/types/shift-swap';

export const useShiftSwapStore = defineStore('shiftSwaps', {
  state: () => ({ list: [] as ShiftSwapRequest[], total: 0, loading: false }),
  actions: {
    async load(params = {}) {
      this.loading = true;
      try {
        const response = (await fetchSwapRequests(params)) as {
          data: { list: ShiftSwapRequest[]; total: number };
        };
        this.list = response.data.list;
        this.total = response.data.total;
      } finally {
        this.loading = false;
      }
    },
    async create(payload: { requesterShiftId: number; targetShiftId: number }) {
      return createSwapRequest(payload);
    },
    async confirm(id: number) {
      return confirmSwapRequest(id);
    },
    async reject(id: number, reason?: string) {
      return rejectSwapRequest(id, reason);
    },
    async approve(id: number) {
      return approveSwapRequest(id);
    },
    async rejectByApprover(id: number, reason?: string) {
      return rejectSwapRequestByApprover(id, reason);
    },
    async withdraw(id: number) {
      return withdrawSwapRequest(id);
    }
  }
});
