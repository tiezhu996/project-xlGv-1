<template>
  <div class="todo-cards">
    <div class="todo-head">
      <h2>{{ title }}</h2>
      <el-tag type="warning" round>{{ todos.length }} 项待办</el-tag>
    </div>
    <el-empty v-if="!todos.length" description="暂无待办" :image-size="60" />
    <div v-else class="cards">
      <article v-for="row in todos" :key="row.id" class="card">
        <header>
          <el-tag :type="statusTag(row.status)" size="small">{{ statusLabel(row.status) }}</el-tag>
          <span class="muted">#{{ row.id }}</span>
        </header>
        <div class="pair">
          <div>
            <strong>{{ row.requester?.name ?? `员工 ${row.requesterEmployeeId}` }}</strong>
            <div class="muted">{{ formatShift(row.requesterShift) }}</div>
          </div>
          <el-icon><Switch /></el-icon>
          <div>
            <strong>{{ row.target?.name ?? `员工 ${row.targetEmployeeId}` }}</strong>
            <div class="muted">{{ formatShift(row.targetShift) }}</div>
          </div>
        </div>
        <p v-if="row.reason" class="reason">原因：{{ row.reason }}</p>
        <footer>
          <template v-if="canPeerAct(row)">
            <el-button size="small" type="success" @click="onConfirm(row)">确认</el-button>
            <el-button size="small" type="danger" @click="onReject(row)">拒绝</el-button>
          </template>
          <template v-if="canApprove(row)">
            <el-button size="small" type="primary" @click="onApprove(row)">审批通过</el-button>
            <el-button size="small" type="danger" @click="onReject(row)">拒绝</el-button>
          </template>
        </footer>
      </article>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { Switch } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  fetchSwapTodos,
  confirmSwapRequest,
  rejectSwapRequest,
  approveSwapRequest
} from '@/api/shift';
import {
  ShiftSwapStatus,
  ShiftSwapStatusLabel,
  ShiftSwapStatusTagType,
  ShiftTypeLabel,
  UserRole,
  type ShiftSwapStatusValue
} from '@/constants/enums';
import { useAuthStore } from '@/stores/authStore';
import type { ShiftSwapRequest, SwapShiftBrief } from '@/types/shift';

const emit = defineEmits<{ changed: [] }>();

const auth = useAuthStore();
const todos = ref<ShiftSwapRequest[]>([]);
const title = ref('换班待办');

function labelType(type: string) {
  return ShiftTypeLabel[type as keyof typeof ShiftTypeLabel] ?? type;
}

function statusLabel(status: ShiftSwapStatusValue) {
  return ShiftSwapStatusLabel[status];
}

function statusTag(status: ShiftSwapStatusValue) {
  return ShiftSwapStatusTagType[status];
}

function formatShift(shift?: SwapShiftBrief) {
  if (!shift) return '-';
  return `${shift.date} ${labelType(shift.shiftType)} ${shift.startTime}-${shift.endTime}`;
}

function canPeerAct(row: ShiftSwapRequest) {
  return row.status === ShiftSwapStatus.PENDING && row.targetEmployeeId === auth.user?.employeeId;
}

function canApprove(row: ShiftSwapRequest) {
  if (row.status !== ShiftSwapStatus.PEER_CONFIRMED) return false;
  if (auth.user?.role === UserRole.OWNER) return true;
  return auth.user?.role === UserRole.MANAGER && auth.user?.storeId === row.storeId;
}

async function load() {
  const res = (await fetchSwapTodos()) as { data: { role: string | null; list: ShiftSwapRequest[] } };
  todos.value = res.data.list;
  const role = res.data.role;
  title.value =
    role === UserRole.EMPLOYEE ? '待我确认的换班' : role === UserRole.MANAGER ? '本店待审批换班' : '全部换班待办';
}

async function onConfirm(row: ShiftSwapRequest) {
  await confirmSwapRequest(row.id);
  ElMessage.success('已确认，等待管理员审批');
  await refresh();
}

async function onReject(row: ShiftSwapRequest) {
  const { value } = await ElMessageBox.prompt('请输入拒绝原因（选填）', '拒绝换班', {
    inputType: 'textarea',
    inputValue: ''
  });
  await rejectSwapRequest(row.id, value || undefined);
  ElMessage.success('已拒绝');
  await refresh();
}

async function onApprove(row: ShiftSwapRequest) {
  await ElMessageBox.confirm('审批通过后将原子互换双方班次归属，是否继续？', '审批确认', { type: 'warning' });
  await approveSwapRequest(row.id);
  ElMessage.success('审批通过，班次已互换');
  await refresh();
}

async function refresh() {
  await load();
  emit('changed');
}

defineExpose({ load });
onMounted(load);
</script>

<style scoped>
.todo-cards {
  display: grid;
  gap: 12px;
}

.todo-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.cards {
  display: grid;
  gap: 12px;
}

.card {
  border: 1px solid #e6e0d4;
  border-radius: 10px;
  padding: 12px;
  background: #fbf9f4;
  display: grid;
  gap: 8px;
}

.card header {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pair {
  display: flex;
  align-items: center;
  gap: 12px;
  justify-content: space-between;
}

.reason {
  margin: 0;
  font-size: 13px;
  color: #606266;
}

.muted {
  color: #909399;
  font-size: 12px;
}
</style>
