<template>
  <div class="swap-box">
    <el-steps :active="1" finish-status="success" simple>
      <el-step title="员工发起" />
      <el-step title="对方确认" />
      <el-step title="管理员审批" />
    </el-steps>
    <el-alert
      title="换班流转已纳入审计范围：发起、确认、拒绝、撤回与审批均会记录到操作日志。"
      type="info"
      show-icon
      :closable="false"
    />

    <div class="actions">
      <el-button type="primary" :icon="Switch" :disabled="!myEmployeeId" @click="openForm">发起换班</el-button>
      <el-button :icon="Refresh" @click="loadAll">刷新</el-button>
    </div>

    <el-table :data="requests" size="small" empty-text="暂无换班申请" border>
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="timeline-wrap">
            <el-timeline>
              <el-timeline-item
                v-for="(node, idx) in buildTimeline(row)"
                :key="idx"
                :timestamp="node.time"
                :type="node.type"
              >
                <strong>{{ node.title }}</strong>
                <span v-if="node.operator" class="muted"> · 操作人：{{ node.operator }}</span>
                <div v-if="node.remark" class="muted">备注：{{ node.remark }}</div>
              </el-timeline-item>
            </el-timeline>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="发起方" min-width="120">
        <template #default="{ row }">
          {{ row.requester?.name ?? `员工 ${row.requesterEmployeeId}` }}
          <div class="muted">{{ formatShift(row.requesterShift) }}</div>
        </template>
      </el-table-column>
      <el-table-column label="对方" min-width="120">
        <template #default="{ row }">
          {{ row.target?.name ?? `员工 ${row.targetEmployeeId}` }}
          <div class="muted">{{ formatShift(row.targetShift) }}</div>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="110">
        <template #default="{ row }">
          <el-tag :type="statusTag(row.status)" size="small">
            {{ statusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="220">
        <template #default="{ row }">
          <!-- 对方：仅在待确认时可确认/拒绝 -->
          <template v-if="canPeerAct(row)">
            <el-button size="small" type="success" @click="onConfirm(row)">确认</el-button>
            <el-button size="small" type="danger" @click="onReject(row)">拒绝</el-button>
          </template>
          <!-- 发起人：仅在待确认时可撤回 -->
          <el-button v-if="canWithdraw(row)" size="small" @click="onWithdraw(row)">撤回</el-button>
          <!-- 审批人：待审批时可审批通过/拒绝 -->
          <template v-if="canApprove(row)">
            <el-button size="small" type="primary" @click="onApprove(row)">审批通过</el-button>
            <el-button size="small" type="danger" @click="onReject(row)">拒绝</el-button>
          </template>
          <span v-if="isTerminal(row.status)" class="muted">已结束</span>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="formVisible" title="发起换班申请" width="480px">
      <el-form label-width="96px">
        <el-form-item label="我的班次">
          <el-select v-model="form.requesterShiftId" placeholder="选择本人未来未开始班次" filterable @change="onMyShiftChange">
            <el-option
              v-for="shift in myFutureShifts"
              :key="shift.id"
              :label="formatOwnShift(shift)"
              :value="shift.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="对方班次">
          <el-select v-model="form.targetShiftId" placeholder="选择同店同事未来未开始班次" filterable :disabled="!form.requesterShiftId">
            <el-option
              v-for="shift in colleagueFutureShifts"
              :key="shift.id"
              :label="formatColleagueShift(shift)"
              :value="shift.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="换班原因">
          <el-input v-model="form.reason" type="textarea" :rows="2" maxlength="200" show-word-limit placeholder="选填" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="formVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="onSubmit">提交</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { Refresh, Switch } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  fetchShifts,
  fetchSwapRequests,
  createSwapRequest,
  confirmSwapRequest,
  rejectSwapRequest,
  withdrawSwapRequest,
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
import type { Shift, ShiftSwapRequest, SwapShiftBrief } from '@/types/shift';

const auth = useAuthStore();
const myEmployeeId = computed(() => auth.user?.employeeId ?? null);
const myStoreId = computed(() => auth.user?.storeId ?? null);
const myRole = computed(() => auth.user?.role);

const requests = ref<ShiftSwapRequest[]>([]);
const allShifts = ref<Shift[]>([]);
const formVisible = ref(false);
const submitting = ref(false);
const form = reactive<{ requesterShiftId: number | null; targetShiftId: number | null; reason: string }>({
  requesterShiftId: null,
  targetShiftId: null,
  reason: ''
});

function isFutureUnstarted(shift: Shift) {
  return new Date(`${shift.date}T${shift.startTime}`).getTime() > Date.now();
}

const myFutureShifts = computed(() =>
  allShifts.value.filter((s) => s.employeeId === myEmployeeId.value && isFutureUnstarted(s))
);

const colleagueFutureShifts = computed(() => {
  const mine = allShifts.value.find((s) => s.id === form.requesterShiftId);
  if (!mine) return [];
  return allShifts.value.filter(
    (s) => s.employeeId !== myEmployeeId.value && s.storeId === mine.storeId && isFutureUnstarted(s)
  );
});

function labelType(type: string) {
  return ShiftTypeLabel[type as keyof typeof ShiftTypeLabel] ?? type;
}

function formatOwnShift(shift: Shift) {
  return `${shift.date} ${labelType(shift.shiftType)} ${shift.startTime}-${shift.endTime}`;
}

function formatColleagueShift(shift: Shift) {
  const name = shift.employee?.name ?? `员工 ${shift.employeeId}`;
  return `${name} · ${shift.date} ${labelType(shift.shiftType)} ${shift.startTime}-${shift.endTime}`;
}

function formatShift(shift?: SwapShiftBrief) {
  if (!shift) return '-';
  return `${shift.date} ${labelType(shift.shiftType)} ${shift.startTime}-${shift.endTime}`;
}

function statusLabel(status: ShiftSwapStatusValue) {
  return ShiftSwapStatusLabel[status];
}

function statusTag(status: ShiftSwapStatusValue) {
  return ShiftSwapStatusTagType[status];
}

function isTerminal(status: string) {
  return (
    status === ShiftSwapStatus.APPROVED ||
    status === ShiftSwapStatus.REJECTED ||
    status === ShiftSwapStatus.WITHDRAWN
  );
}

function formatTime(value?: string | null) {
  if (!value) return '';
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}

interface TimelineNode {
  title: string;
  time: string;
  operator?: string;
  remark?: string;
  type: 'primary' | 'success' | 'warning' | 'danger' | 'info';
}

/**
 * 构建换班记录时间线：展示确认/审批操作人、时间与备注，终态形成完整时间线。
 */
function buildTimeline(row: ShiftSwapRequest): TimelineNode[] {
  const nodes: TimelineNode[] = [];
  nodes.push({
    title: '发起换班',
    time: formatTime(row.createdAt),
    operator: row.requester?.name ?? `员工 ${row.requesterEmployeeId}`,
    remark: row.reason ?? undefined,
    type: 'primary'
  });

  if (row.status === ShiftSwapStatus.WITHDRAWN) {
    nodes.push({ title: '发起人撤回', time: formatTime(row.peerDecisionAt), operator: row.requester?.name, type: 'info' });
    return nodes;
  }

  // 对方确认（PEER_CONFIRMED 或已进入审批阶段后的 APPROVED）
  if (
    row.status === ShiftSwapStatus.PEER_CONFIRMED ||
    row.status === ShiftSwapStatus.APPROVED ||
    (row.status === ShiftSwapStatus.REJECTED && row.approverUserId)
  ) {
    nodes.push({
      title: '对方确认',
      time: formatTime(row.peerDecisionAt),
      operator: row.target?.name ?? `员工 ${row.targetEmployeeId}`,
      type: 'success'
    });
  }

  const approverName = row.approver?.Employee?.name ?? row.approver?.username;
  if (row.status === ShiftSwapStatus.APPROVED) {
    nodes.push({
      title: '审批通过（班次归属已互换）',
      time: formatTime(row.approvedAt),
      operator: approverName,
      remark: row.decisionRemark ?? undefined,
      type: 'success'
    });
  } else if (row.status === ShiftSwapStatus.REJECTED) {
    // 拒绝可能来自对方(PENDING阶段)或审批人(PEER_CONFIRMED阶段)
    nodes.push({
      title: row.approverUserId ? '审批拒绝' : '对方拒绝',
      time: formatTime(row.approverUserId ? row.approvedAt : row.peerDecisionAt),
      operator: row.approverUserId ? approverName : row.target?.name,
      remark: row.decisionRemark ?? undefined,
      type: 'danger'
    });
  }

  return nodes;
}

function canPeerAct(row: ShiftSwapRequest) {
  return row.status === ShiftSwapStatus.PENDING && row.targetEmployeeId === myEmployeeId.value;
}

function canWithdraw(row: ShiftSwapRequest) {
  return row.status === ShiftSwapStatus.PENDING && row.requesterEmployeeId === myEmployeeId.value;
}

function canApprove(row: ShiftSwapRequest) {
  if (row.status !== ShiftSwapStatus.PEER_CONFIRMED) return false;
  if (myRole.value === UserRole.OWNER) return true;
  return myRole.value === UserRole.MANAGER && myStoreId.value === row.storeId;
}

function onMyShiftChange() {
  form.targetShiftId = null;
}

function openForm() {
  form.requesterShiftId = null;
  form.targetShiftId = null;
  form.reason = '';
  formVisible.value = true;
}

async function loadShifts() {
  const res = (await fetchShifts({ pageSize: 100 })) as { data: { list: Shift[] } };
  allShifts.value = res.data.list;
}

async function loadRequests() {
  const res = (await fetchSwapRequests({ pageSize: 100 })) as { data: { list: ShiftSwapRequest[] } };
  requests.value = res.data.list;
}

async function loadAll() {
  await Promise.all([loadShifts(), loadRequests()]);
}

async function onSubmit() {
  if (!form.requesterShiftId || !form.targetShiftId) {
    ElMessage.warning('请选择本人班次与对方班次');
    return;
  }
  submitting.value = true;
  try {
    await createSwapRequest({
      requesterShiftId: form.requesterShiftId,
      targetShiftId: form.targetShiftId,
      reason: form.reason || undefined
    });
    ElMessage.success('换班申请已提交');
    formVisible.value = false;
    await loadRequests();
  } finally {
    submitting.value = false;
  }
}

async function onConfirm(row: ShiftSwapRequest) {
  await confirmSwapRequest(row.id);
  ElMessage.success('已确认，等待管理员审批');
  await loadRequests();
}

async function onWithdraw(row: ShiftSwapRequest) {
  await ElMessageBox.confirm('确认撤回该换班申请？', '提示', { type: 'warning' });
  await withdrawSwapRequest(row.id);
  ElMessage.success('已撤回');
  await loadRequests();
}

async function onReject(row: ShiftSwapRequest) {
  const { value } = await ElMessageBox.prompt('请输入拒绝原因（选填）', '拒绝换班', {
    inputType: 'textarea',
    inputValue: ''
  });
  await rejectSwapRequest(row.id, value || undefined);
  ElMessage.success('已拒绝');
  await loadRequests();
}

async function onApprove(row: ShiftSwapRequest) {
  await ElMessageBox.confirm('审批通过后将原子互换双方班次归属，是否继续？', '审批确认', { type: 'warning' });
  await approveSwapRequest(row.id);
  ElMessage.success('审批通过，班次已互换');
  await loadAll();
}

defineExpose({ load: loadAll });
onMounted(loadAll);
</script>

<style scoped>
.swap-box {
  display: grid;
  gap: 16px;
}

.actions {
  display: flex;
  gap: 12px;
}

.muted {
  color: #909399;
  font-size: 12px;
}

.timeline-wrap {
  padding: 8px 16px;
}
</style>
