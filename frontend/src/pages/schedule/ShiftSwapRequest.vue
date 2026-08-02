<template>
  <div class="swap-box">
    <el-steps :active="activeStep" finish-status="success" align-center>
      <el-step title="员工发起" description="本人未来班次" />
      <el-step title="对方确认" description="同店同事" />
      <el-step title="店长审批" description="原子互换" />
    </el-steps>

    <div class="swap-toolbar">
      <el-select v-model="statusFilter" placeholder="全部状态" clearable style="width: 160px" @change="loadSwaps">
        <el-option v-for="(label, value) in ShiftSwapStatusLabel" :key="value" :label="label" :value="value" />
      </el-select>
      <el-button :icon="Refresh" @click="loadSwaps">刷新</el-button>
      <el-button v-if="canCreate" type="primary" :icon="Switch" @click="openCreateDialog">发起换班</el-button>
    </div>

    <el-alert
      title="流程：PENDING（待确认）→ PEER_CONFIRMED（待审批）→ APPROVED（已通过）。拒绝/撤回为终态，终态不可修改。"
      type="info"
      :closable="false"
      show-icon
    />

    <el-table :data="swapStore.list" v-loading="swapStore.loading" stripe empty-text="暂无换班申请">
      <el-table-column label="申请人" min-width="120">
        <template #default="{ row }">
          <EmployeeAvatar :name="row.requester?.name ?? `员工${row.requesterId}`" :employee-no="row.requester?.employeeNo ?? 'EMP'" size="sm" />
        </template>
      </el-table-column>
      <el-table-column label="我的班次" min-width="180">
        <template #default="{ row }">{{ formatShift(row.requesterShift) }}</template>
      </el-table-column>
      <el-table-column label="对方" min-width="120">
        <template #default="{ row }">
          <EmployeeAvatar :name="row.targetEmployee?.name ?? `员工${row.targetEmployeeId}`" :employee-no="row.targetEmployee?.employeeNo ?? 'EMP'" size="sm" />
        </template>
      </el-table-column>
      <el-table-column label="对方班次" min-width="180">
        <template #default="{ row }">{{ formatShift(row.targetShift) }}</template>
      </el-table-column>
      <el-table-column label="状态" width="120">
        <template #default="{ row }">
          <el-tag :type="(ShiftSwapStatusType[row.status as keyof typeof ShiftSwapStatusType] as never) || 'info'">
            {{ ShiftSwapStatusLabel[row.status as keyof typeof ShiftSwapStatusLabel] }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="时间" min-width="160">
        <template #default="{ row }">{{ formatTimestamp(row) }}</template>
      </el-table-column>
      <el-table-column v-if="hasActions" label="操作" width="280" fixed="right">
        <template #default="{ row }">
          <template v-if="isTarget(row) && row.status === ShiftSwapStatus.PENDING">
            <el-button size="small" type="success" @click="onConfirm(row)">确认</el-button>
            <el-button size="small" type="danger" @click="onReject(row)">拒绝</el-button>
          </template>
          <template v-if="canApprove && row.status === ShiftSwapStatus.PEER_CONFIRMED">
            <el-button size="small" type="success" @click="onApprove(row)">通过</el-button>
            <el-button size="small" type="danger" @click="onApproveReject(row)">驳回</el-button>
          </template>
          <template v-if="isRequester(row) && row.status === ShiftSwapStatus.PENDING">
            <el-button size="small" @click="onWithdraw(row)">撤回</el-button>
          </template>
          <el-button size="small" text @click="viewTimeline(row)">时间线</el-button>
          <span v-if="row.rejectReason" class="reject-reason">原因：{{ row.rejectReason }}</span>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="timelineVisible" title="换班记录时间线" width="520px">
      <el-timeline>
        <el-timeline-item v-for="(event, index) in timeline" :key="index" :timestamp="formatDate(event.timestamp)" placement="top">
          <el-card shadow="never">
            <h4>{{ event.label }}</h4>
            <p>操作人：{{ event.operator?.username ?? '系统' }}</p>
            <p v-if="event.note">备注：{{ event.note }}</p>
          </el-card>
        </el-timeline-item>
      </el-timeline>
      <el-empty v-if="!timeline.length" description="暂无操作记录" />
    </el-dialog>

    <el-dialog v-model="createVisible" title="发起换班申请" width="560px">
      <el-form :model="form" label-width="100px">
        <el-form-item label="我的班次">
          <el-select v-model="form.requesterShiftId" placeholder="选择本人未来未开始的班次" style="width: 100%" @change="onRequesterShiftChange">
            <el-option v-for="shift in myFutureShifts" :key="shift.id" :label="formatShiftOption(shift)" :value="shift.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="对方班次">
          <el-select v-model="form.targetShiftId" placeholder="选择同店同事的班次" style="width: 100%" :disabled="!form.requesterShiftId">
            <el-option v-for="shift in availableTargetShifts" :key="shift.id" :label="formatShiftOption(shift)" :value="shift.id" />
          </el-select>
        </el-form-item>
        <el-alert v-if="form.requesterShiftId && form.targetShiftId" title="提交后将通知对方确认；对方确认后由店长/老板审批，审批通过后双方班次归属原子互换。" type="warning" :closable="false" show-icon />
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" :disabled="!form.requesterShiftId || !form.targetShiftId" @click="submitCreate">提交申请</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Refresh, Switch } from '@element-plus/icons-vue';
import EmployeeAvatar from '@/components/common/EmployeeAvatar.vue';
import { useShiftSwapStore } from '@/stores/shiftSwapStore';
import { useShiftStore } from '@/stores/shiftStore';
import { useAuthStore } from '@/stores/authStore';
import { ShiftSwapStatus, ShiftSwapStatusLabel, ShiftSwapStatusType, UserRole } from '@/constants/enums';
import { fetchSwapTimeline } from '@/api/shift';
import type { Shift } from '@/types/shift';
import type { ShiftSwapRequest as SwapRequest, SwapTimelineEvent } from '@/types/shift-swap';

const swapStore = useShiftSwapStore();
const shiftStore = useShiftStore();
const authStore = useAuthStore();

const statusFilter = ref<string>('');
const createVisible = ref(false);
const submitting = ref(false);
const form = reactive({ requesterShiftId: null as number | null, targetShiftId: null as number | null });

const currentUser = computed(() => authStore.user);
const canCreate = computed(() => Boolean(currentUser.value?.employeeId));
const canApprove = computed(() => {
  const role = currentUser.value?.role;
  return role === UserRole.OWNER || role === UserRole.MANAGER;
});
const hasActions = computed(() => canCreate.value || canApprove.value);

const activeStep = computed(() => {
  if (swapStore.list.some((item) => item.status === ShiftSwapStatus.APPROVED)) return 3;
  if (swapStore.list.some((item) => item.status === ShiftSwapStatus.PEER_CONFIRMED)) return 2;
  return 1;
});

function isFutureShift(shift: Shift): boolean {
  const start = new Date(`${shift.date}T${shift.startTime.length === 5 ? shift.startTime + ':00' : shift.startTime}`);
  return start.getTime() > Date.now();
}

const myFutureShifts = computed<Shift[]>(() => {
  if (!currentUser.value?.employeeId) return [];
  return shiftStore.list
    .filter((shift) => shift.employeeId === currentUser.value!.employeeId && isFutureShift(shift))
    .sort((a, b) => a.date.localeCompare(b.date));
});

const selectedRequesterShift = computed(() => myFutureShifts.value.find((shift) => shift.id === form.requesterShiftId) ?? null);

const availableTargetShifts = computed<Shift[]>(() => {
  if (!selectedRequesterShift.value || !currentUser.value?.employeeId) return [];
  const occupiedShiftIds = new Set(swapStore.list
    .filter((item) => item.status === ShiftSwapStatus.PENDING || item.status === ShiftSwapStatus.PEER_CONFIRMED)
    .flatMap((item) => [item.requesterShiftId, item.targetShiftId]));
  return shiftStore.list
    .filter((shift) =>
      shift.storeId === selectedRequesterShift.value!.storeId &&
      shift.employeeId !== currentUser.value!.employeeId &&
      isFutureShift(shift) &&
      !occupiedShiftIds.has(shift.id)
    )
    .sort((a, b) => a.date.localeCompare(b.date));
});

function formatShift(shift?: Shift): string {
  if (!shift) return '-';
  return `${shift.date} ${shift.startTime}-${shift.endTime}`;
}

function formatShiftOption(shift: Shift): string {
  const name = shift.employee?.name ?? `员工${shift.employeeId}`;
  return `${shift.date} ${shift.startTime}-${shift.endTime} · ${name}`;
}

function formatTimestamp(row: SwapRequest): string {
  if (row.status === ShiftSwapStatus.APPROVED && row.approvedAt) return `审批于 ${formatDate(row.approvedAt)}`;
  if (row.status === ShiftSwapStatus.REJECTED && row.rejectedAt) return `拒绝于 ${formatDate(row.rejectedAt)}`;
  if (row.status === ShiftSwapStatus.WITHDRAWN && row.withdrawnAt) return `撤回于 ${formatDate(row.withdrawnAt)}`;
  if (row.status === ShiftSwapStatus.PEER_CONFIRMED && row.peerConfirmedAt) return `确认于 ${formatDate(row.peerConfirmedAt)}`;
  return formatDate(row.createdAt);
}

function formatDate(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return date.toLocaleString('zh-CN', { hour12: false });
}

function isRequester(row: SwapRequest): boolean {
  return row.requesterId === currentUser.value?.employeeId;
}

function isTarget(row: SwapRequest): boolean {
  return row.targetEmployeeId === currentUser.value?.employeeId;
}

async function loadSwaps() {
  const params: Record<string, unknown> = {};
  if (statusFilter.value) params.status = statusFilter.value;
  await swapStore.load(params);
}

function openCreateDialog() {
  form.requesterShiftId = null;
  form.targetShiftId = null;
  if (shiftStore.list.length === 0) {
    void shiftStore.load();
  }
  createVisible.value = true;
}

function onRequesterShiftChange() {
  form.targetShiftId = null;
}

async function submitCreate() {
  if (!form.requesterShiftId || !form.targetShiftId) return;
  submitting.value = true;
  try {
    await swapStore.create({ requesterShiftId: form.requesterShiftId, targetShiftId: form.targetShiftId });
    ElMessage.success('换班申请已提交，等待对方确认');
    createVisible.value = false;
    await loadSwaps();
  } catch {
    // request interceptor surfaces the error
  } finally {
    submitting.value = false;
  }
}

async function onConfirm(row: SwapRequest) {
  try {
    await ElMessageBox.confirm('确认接受本次换班申请？确认后将提交店长/老板审批。', '确认换班', { type: 'warning' });
    await swapStore.confirm(row.id);
    ElMessage.success('已确认，等待审批');
    await loadSwaps();
    await shiftStore.load();
  } catch {
    // user cancelled or request failed
  }
}

async function onReject(row: SwapRequest) {
  try {
    const { value } = await ElMessageBox.prompt('请输入拒绝原因（可选）', '拒绝换班', {
      confirmButtonText: '确认拒绝',
      cancelButtonText: '取消',
      inputType: 'textarea',
      inputValidator: () => true
    });
    await swapStore.reject(row.id, value);
    ElMessage.success('已拒绝');
    await loadSwaps();
  } catch {
    // cancelled
  }
}

async function onApprove(row: SwapRequest) {
  try {
    await ElMessageBox.confirm('审批通过后将原子互换双方班次归属，此操作不可撤销。', '审批换班', { type: 'warning' });
    await swapStore.approve(row.id);
    ElMessage.success('审批通过，班次已互换');
    await loadSwaps();
    await shiftStore.load();
  } catch {
    // cancelled
  }
}

async function onApproveReject(row: SwapRequest) {
  try {
    const { value } = await ElMessageBox.prompt('请输入驳回原因', '驳回换班', {
      confirmButtonText: '确认驳回',
      cancelButtonText: '取消',
      inputType: 'textarea'
    });
    await swapStore.rejectByApprover(row.id, value);
    ElMessage.success('已驳回');
    await loadSwaps();
  } catch {
    // cancelled
  }
}

async function onWithdraw(row: SwapRequest) {
  try {
    await ElMessageBox.confirm('撤回后本次申请终止，确定撤回吗？', '撤回换班', { type: 'warning' });
    await swapStore.withdraw(row.id);
    ElMessage.success('已撤回');
    await loadSwaps();
  } catch {
    // cancelled
  }
}

const timelineVisible = ref(false);
const timeline = ref<SwapTimelineEvent[]>([]);

async function viewTimeline(row: SwapRequest) {
  timelineVisible.value = true;
  timeline.value = [];
  const response = await fetchSwapTimeline(row.id) as { data: SwapTimelineEvent[] };
  timeline.value = response.data;
}

onMounted(async () => {
  await Promise.all([loadSwaps(), shiftStore.load()]);
});
</script>

<style scoped>
.swap-box {
  display: grid;
  gap: 16px;
}

.swap-toolbar {
  display: flex;
  gap: 12px;
  align-items: center;
}

.reject-reason {
  display: inline-block;
  margin-top: 6px;
  color: #c45656;
  font-size: 12px;
}
</style>
