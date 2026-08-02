import { ElMessage, ElMessageBox } from 'element-plus';
import {
  confirmSwapRequest,
  rejectSwapRequest,
  approveSwapRequest,
  rejectSwapRequestByApprover
} from '@/api/shift';
import type { SwapTodoItem } from '@/types/shift-swap';

export function useSwapActions(onChanged?: () => void | Promise<void>) {
  async function confirm(item: SwapTodoItem) {
    await ElMessageBox.confirm('确认接受本次换班申请？确认后提交店长/老板审批。', '确认换班', { type: 'warning' });
    await confirmSwapRequest(item.id);
    ElMessage.success('已确认');
    await onChanged?.();
  }

  async function reject(item: SwapTodoItem) {
    const { value } = await ElMessageBox.prompt('请输入拒绝原因（可选）', '拒绝换班', {
      confirmButtonText: '确认拒绝',
      cancelButtonText: '取消',
      inputType: 'textarea',
      inputValidator: () => true
    });
    await rejectSwapRequest(item.id, value);
    ElMessage.success('已拒绝');
    await onChanged?.();
  }

  async function approve(item: SwapTodoItem) {
    await ElMessageBox.confirm('审批通过后原子互换双方班次归属，不可撤销。', '审批换班', { type: 'warning' });
    await approveSwapRequest(item.id);
    ElMessage.success('审批通过，班次已互换');
    await onChanged?.();
  }

  async function approveReject(item: SwapTodoItem) {
    const { value } = await ElMessageBox.prompt('请输入驳回原因', '驳回换班', {
      confirmButtonText: '确认驳回',
      cancelButtonText: '取消',
      inputType: 'textarea'
    });
    await rejectSwapRequestByApprover(item.id, value);
    ElMessage.success('已驳回');
    await onChanged?.();
  }

  return { confirm, reject, approve, approveReject };
}
