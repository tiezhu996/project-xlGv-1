<template>
  <div class="swap-box">
    <div class="swap-toolbar">
      <el-select v-model="statusFilter" placeholder="全部状态" clearable style="width: 150px" @change="loadSwaps">
        <el-option v-for="(label, value) in SwapStatusLabel" :key="value" :label="label" :value="value" />
      </el-select>
      <el-button @click="loadSwaps">刷新</el-button>
      <el-button v-if="canInitiate" type="primary" :icon="Switch" @click="openCreateDialog">发起换班</el-button>
    </div>

    <el-table :data="swaps" v-loading="loading" size="small" empty-text="暂无换班申请" row-key="id">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="timeline-wrap">
            <el-timeline>
              <el-timeline-item
                v-for="node in buildTimeline(row)"
                :key="node.key"
                :type="node.type"
                :timestamp="node.timestamp"
                placement="top"
              >
                <strong>{{ node.title }}</strong>
                <div v-if="node.operator" class="muted">操作人：{{ node.operator }}</div>
                <div v-if="node.note" class="note-text">备注：{{ node.note }}</div>
              </el-timeline-item>
            </el-timeline>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="申请人" min-width="110">
        <template #default="{ row }">
          {{ row.requester?.name ?? `员工${row.requesterId}` }}
        </template>
      </el-table-column>
      <el-table-column label="本人班次" min-width="170">
        <template #default="{ row }">
          <div v-if="row.requesterShift">
            <div>{{ formatShift(row.requesterShift) }}</div>
            <small class="muted">{{ row.requesterShift.date }} {{ row.requesterShift.startTime }}-{{ row.requesterShift.endTime }}</small>
          </div>
          <span v-else class="muted">班次已删除</span>
        </template>
      </el-table-column>
      <el-table-column label="对方" min-width="110">
        <template #default="{ row }">
          {{ row.targetEmployee?.name ?? `员工${row.targetEmployeeId}` }}
        </template>
      </el-table-column>
      <el-table-column label="对方班次" min-width="170">
        <template #default="{ row }">
          <div v-if="row.targetShift">
            <div>{{ formatShift(row.targetShift) }}</div>
            <small class="muted">{{ row.targetShift.date }} {{ row.targetShift.startTime }}-{{ row.targetShift.endTime }}</small>
          </div>
          <span v-else class="muted">班次已删除</span>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="110">
        <template #default="{ row }">
          <el-tag :type="tagType(row.status)" size="small">{{ statusLabel(row.status) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="220" fixed="right">
        <template #default="{ row }">
          <template v-if="row.status === SwapStatus.PENDING">
            <el-button v-if="isTarget(row)" link type="primary" size="small" @click="openNoteDialog(row, 'confirm')">确认</el-button>
            <el-button v-if="isTarget(row)" link type="danger" size="small" @click="openRejectDialog(row)">拒绝</el-button>
            <el-button v-if="isRequester(row)" link type="warning" size="small" @click="handleWithdraw(row)">撤回</el-button>
          </template>
          <template v-else-if="row.status === SwapStatus.PEER_CONFIRMED">
            <el-button v-if="canApprove" link type="success" size="small" :loading="approvingId === row.id" @click="openNoteDialog(row, 'approve')">审批通过</el-button>
            <span v-else class="muted">等待审批</span>
          </template>
          <template v-else>
            <span v-if="row.status === SwapStatus.REJECTED && row.rejectReason" class="reject-reason">
              原因：{{ row.rejectReason }}
            </span>
            <span v-else class="muted">—</span>
          </template>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="createVisible" title="发起换班申请" width="520px">
      <el-form label-width="90px">
        <el-form-item label="我的班次">
          <el-select v-model="createForm.requesterShiftId" placeholder="选择本人未来班次" style="width: 100%" @change="onRequesterShiftChange">
            <el-option
              v-for="shift in myFutureShifts"
              :key="shift.id"
              :label="`${shift.date} ${ShiftTypeLabel[shift.shiftType as keyof typeof ShiftTypeLabel]} ${shift.startTime}-${shift.endTime}`"
              :value="shift.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="对方班次">
          <el-select v-model="createForm.targetShiftId" placeholder="选择同店同事班次" style="width: 100%" :disabled="!createForm.requesterShiftId">
            <el-option
              v-for="shift in colleagueShifts"
              :key="shift.id"
              :label="`${shift.date} ${ShiftTypeLabel[shift.shiftType as keyof typeof ShiftTypeLabel]} ${shift.startTime}-${shift.endTime}（${shift.employee?.name ?? '员工'+shift.employeeId}）`"
              :value="shift.id"
            />
          </el-select>
        </el-form-item>
        <el-alert
          v-if="createForm.requesterShiftId"
          title="提交后将通知对方确认，对方确认后由店长或老板审批。审批通过后双方班次员工归属将原子互换。"
          type="info"
          :closable="false"
          show-icon
        />
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" :disabled="!createForm.requesterShiftId || !createForm.targetShiftId" @click="handleCreate">提交申请</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="rejectVisible" title="拒绝换班申请" width="420px">
      <el-input v-model="rejectReason" type="textarea" :rows="3" placeholder="请填写拒绝原因（选填）" />
      <template #footer>
        <el-button @click="rejectVisible = false">取消</el-button>
        <el-button type="danger" :loading="submitting" @click="handleReject">确认拒绝</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="noteVisible" :title="noteDialogTitle" width="420px">
      <el-input v-model="actionNote" type="textarea" :rows="3" :placeholder="noteDialogPlaceholder" />
      <template #footer>
        <el-button @click="noteVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting || approvingId !== null" @click="confirmNoteAction">确认</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { Switch } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  fetchSwapRequests,
  createSwapRequest,
  confirmSwapRequest,
  rejectSwapRequest,
  withdrawSwapRequest,
  approveSwapRequest
} from '@/api/shift';
import {
  ShiftTypeLabel,
  ShiftSwapStatus as SwapStatus,
  ShiftSwapStatusLabel as SwapStatusLabel,
  ShiftSwapStatusType as SwapStatusType,
  UserRole
} from '@/constants/enums';
import type { ShiftSwapRequest, Shift } from '@/types/shift';
import { useAuthStore } from '@/stores/authStore';
import { useShiftStore } from '@/stores/shiftStore';

const emit = defineEmits<{ refreshed: [] }>();

const auth = useAuthStore();
const shiftStore = useShiftStore();

const swaps = ref<ShiftSwapRequest[]>([]);
const loading = ref(false);
const submitting = ref(false);
const approvingId = ref<number | null>(null);
const statusFilter = ref('');

const createVisible = ref(false);
const rejectVisible = ref(false);
const rejectReason = ref('');
const rejectingSwap = ref<ShiftSwapRequest | null>(null);

const noteVisible = ref(false);
const actionNote = ref('');
const noteAction = ref<'confirm' | 'approve'>('confirm');
const noteTarget = ref<ShiftSwapRequest | null>(null);

const createForm = reactive({ requesterShiftId: null as number | null, targetShiftId: null as number | null });

const currentUserId = computed(() => auth.user?.employeeId);
const canInitiate = computed(() => Boolean(auth.user?.employeeId));
const canApprove = computed(() => {
  const role = auth.user?.role;
  return role === UserRole.OWNER || role === UserRole.MANAGER;
});

const noteDialogTitle = computed(() => (noteAction.value === 'confirm' ? '确认换班' : '审批换班'));
const noteDialogPlaceholder = computed(() =>
  noteAction.value === 'confirm' ? '请输入确认备注（选填）' : '请输入审批意见（选填）'
);

const isFutureShift = (shift: Shift) => {
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toTimeString().slice(0, 8);
  if (shift.date > today) return true;
  if (shift.date < today) return false;
  return shift.startTime > now;
};

const allShifts = computed<Shift[]>(() => shiftStore.list as unknown as Shift[]);

const myFutureShifts = computed(() =>
  allShifts.value.filter((s) => s.employeeId === currentUserId.value && isFutureShift(s))
);

const selectedStoreId = computed(() => {
  const myShift = myFutureShifts.value.find((s) => s.id === createForm.requesterShiftId);
  return myShift?.storeId;
});

const colleagueShifts = computed(() => {
  if (!selectedStoreId.value || !currentUserId.value) return [];
  return allShifts.value.filter(
    (s) =>
      s.storeId === selectedStoreId.value &&
      s.employeeId !== currentUserId.value &&
      isFutureShift(s)
  );
});

function tagType(status: string) {
  return SwapStatusType[status as keyof typeof SwapStatusType] ?? 'info';
}

function statusLabel(status: string) {
  return SwapStatusLabel[status as keyof typeof SwapStatusLabel] ?? status;
}

function formatShift(shift: Shift) {
  return ShiftTypeLabel[shift.shiftType as keyof typeof ShiftTypeLabel] ?? shift.shiftType;
}

function isRequester(row: ShiftSwapRequest) {
  return row.requesterId === currentUserId.value;
}

function isTarget(row: ShiftSwapRequest) {
  return row.targetEmployeeId === currentUserId.value;
}

function formatTime(t: string | null): string {
  if (!t) return '';
  return new Date(t).toLocaleString('zh-CN', { hour12: false });
}

interface TimelineNode {
  key: string;
  title: string;
  timestamp: string;
  type: 'primary' | 'success' | 'danger' | 'warning' | 'info';
  operator?: string;
  note?: string;
}

function buildTimeline(row: ShiftSwapRequest): TimelineNode[] {
  const nodes: TimelineNode[] = [
    {
      key: 'created',
      title: '发起申请',
      timestamp: formatTime(row.createdAt),
      type: 'primary',
      operator: row.requester?.name ?? `员工${row.requesterId}`
    }
  ];

  if (row.confirmedAt) {
    nodes.push({
      key: 'confirmed',
      title: '对方确认',
      timestamp: formatTime(row.confirmedAt),
      type: 'warning',
      operator: row.confirmer?.username ?? row.targetEmployee?.name,
      note: row.confirmNote ?? undefined
    });
  }

  if (row.rejectedAt) {
    nodes.push({
      key: 'rejected',
      title: '对方拒绝',
      timestamp: formatTime(row.rejectedAt),
      type: 'danger',
      operator: row.rejecter?.username ?? row.targetEmployee?.name,
      note: row.rejectReason ?? undefined
    });
  }

  if (row.withdrawnAt) {
    nodes.push({
      key: 'withdrawn',
      title: '申请人撤回',
      timestamp: formatTime(row.withdrawnAt),
      type: 'info',
      operator: row.withdrawer?.username ?? row.requester?.name
    });
  }

  if (row.approvedAt) {
    nodes.push({
      key: 'approved',
      title: '审批通过，班次已互换',
      timestamp: formatTime(row.approvedAt),
      type: 'success',
      operator: row.approver?.username,
      note: row.approveNote ?? undefined
    });
  }

  return nodes;
}

async function loadSwaps() {
  loading.value = true;
  try {
    const params: Record<string, unknown> = {};
    if (statusFilter.value) params.status = statusFilter.value;
    const res = await fetchSwapRequests(params) as { data: { list: ShiftSwapRequest[] } };
    swaps.value = res.data.list;
  } finally {
    loading.value = false;
  }
}

function openCreateDialog() {
  createForm.requesterShiftId = null;
  createForm.targetShiftId = null;
  createVisible.value = true;
}

function onRequesterShiftChange() {
  createForm.targetShiftId = null;
}

async function handleCreate() {
  if (!createForm.requesterShiftId || !createForm.targetShiftId) return;
  submitting.value = true;
  try {
    await createSwapRequest({
      requesterShiftId: createForm.requesterShiftId,
      targetShiftId: createForm.targetShiftId
    });
    ElMessage.success('换班申请已提交，等待对方确认');
    createVisible.value = false;
    await loadSwaps();
  } catch {
    // error handled by interceptor
  } finally {
    submitting.value = false;
  }
}

function openRejectDialog(row: ShiftSwapRequest) {
  rejectingSwap.value = row;
  rejectReason.value = '';
  rejectVisible.value = true;
}

function openNoteDialog(row: ShiftSwapRequest, action: 'confirm' | 'approve') {
  noteTarget.value = row;
  noteAction.value = action;
  actionNote.value = '';
  noteVisible.value = true;
}

async function confirmNoteAction() {
  if (!noteTarget.value) return;
  const row = noteTarget.value;
  const note = actionNote.value || undefined;

  if (noteAction.value === 'confirm') {
    submitting.value = true;
    try {
      await confirmSwapRequest(row.id, { note });
      ElMessage.success('已确认，等待审批');
      noteVisible.value = false;
      await loadSwaps();
    } catch {
      // handled
    } finally {
      submitting.value = false;
    }
  } else {
    approvingId.value = row.id;
    try {
      await approveSwapRequest(row.id, { note });
      ElMessage.success('审批通过，班次已互换');
      noteVisible.value = false;
      await loadSwaps();
      await shiftStore.load();
      emit('refreshed');
    } catch {
      // handled
    } finally {
      approvingId.value = null;
    }
  }
}

async function handleReject() {
  if (!rejectingSwap.value) return;
  submitting.value = true;
  try {
    await rejectSwapRequest(rejectingSwap.value.id, { rejectReason: rejectReason.value || undefined });
    ElMessage.success('已拒绝换班申请');
    rejectVisible.value = false;
    await loadSwaps();
  } catch {
    // handled
  } finally {
    submitting.value = false;
  }
}

async function handleWithdraw(row: ShiftSwapRequest) {
  try {
    await ElMessageBox.confirm('确定撤回此换班申请？撤回后不可恢复。', '撤回申请', { type: 'warning' });
  } catch {
    return;
  }
  submitting.value = true;
  try {
    await withdrawSwapRequest(row.id);
    ElMessage.success('申请已撤回');
    await loadSwaps();
  } catch {
    // handled
  } finally {
    submitting.value = false;
  }
}

onMounted(loadSwaps);

defineExpose({ refresh: loadSwaps });
</script>

<style scoped>
.swap-box {
  display: grid;
  gap: 12px;
}

.swap-toolbar {
  display: flex;
  gap: 8px;
  align-items: center;
}

.muted {
  color: #999;
  font-size: 12px;
}

.reject-reason {
  color: #f56c6c;
  font-size: 12px;
}

.timeline-wrap {
  padding: 12px 24px;
}

.note-text {
  color: #606266;
  font-size: 13px;
  margin-top: 4px;
}
</style>
