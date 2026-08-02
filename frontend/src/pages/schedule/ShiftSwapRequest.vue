<template>
  <div class="swap-box">
    <el-steps :active="1" finish-status="success" align-center>
      <el-step title="员工发起" />
      <el-step title="对方确认" />
      <el-step title="店长/老板审批" />
    </el-steps>
    <el-alert title="仅限本人与同店同事的未开始班次互换；确认后由本店店长或老板审批，全程留痕。" type="info" show-icon />

    <el-form class="swap-form" @submit.prevent>
      <el-select v-model="form.requesterShiftId" placeholder="我的未开始班次" filterable class="shift-select" @change="form.targetShiftId = undefined">
        <el-option v-for="shift in myShifts" :key="shift.id" :value="shift.id" :label="shiftLabel(shift)" />
      </el-select>
      <el-select v-model="form.targetShiftId" placeholder="对方（同店同事）的未开始班次" filterable class="shift-select" :disabled="!form.requesterShiftId">
        <el-option v-for="shift in peerShifts" :key="shift.id" :value="shift.id" :label="shiftLabel(shift, true)" />
      </el-select>
      <el-input v-model="form.reason" placeholder="换班原因（选填）" maxlength="240" class="reason-input" />
      <el-button type="primary" :loading="submitting" :disabled="!form.requesterShiftId || !form.targetShiftId" @click="submit">发起申请</el-button>
    </el-form>

    <el-tabs v-model="activeTab">
      <el-tab-pane :label="`待我确认 (${incoming.length})`" name="incoming">
        <el-table :data="incoming" size="small" empty-text="暂无待确认的申请">
          <el-table-column label="发起人" width="110"><template #default="{ row }">{{ row.requester?.name }}</template></el-table-column>
          <el-table-column label="用我的班次" min-width="190"><template #default="{ row }">{{ shiftLabel(row.targetShift) }}</template></el-table-column>
          <el-table-column label="换对方的班次" min-width="190"><template #default="{ row }">{{ shiftLabel(row.requesterShift) }}</template></el-table-column>
          <el-table-column label="原因" min-width="120" prop="reason" show-overflow-tooltip />
          <el-table-column label="操作" width="150" fixed="right">
            <template #default="{ row }">
              <el-button size="small" type="primary" @click="decide(row, 'confirm')">确认</el-button>
              <el-button size="small" type="danger" plain @click="decide(row, 'reject')">拒绝</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane v-if="canApprove" :label="`待审批 (${awaitingApproval.length})`" name="approval">
        <el-table :data="awaitingApproval" size="small" empty-text="暂无待审批的申请">
          <el-table-column label="发起人" width="110"><template #default="{ row }">{{ row.requester?.name }}</template></el-table-column>
          <el-table-column label="其班次" min-width="180"><template #default="{ row }">{{ shiftLabel(row.requesterShift) }}</template></el-table-column>
          <el-table-column label="对方" width="110"><template #default="{ row }">{{ row.targetEmployee?.name }}</template></el-table-column>
          <el-table-column label="对方班次" min-width="180"><template #default="{ row }">{{ shiftLabel(row.targetShift) }}</template></el-table-column>
          <el-table-column label="操作" width="150" fixed="right">
            <template #default="{ row }">
              <el-button size="small" type="success" @click="approve(row, 'approve')">通过</el-button>
              <el-button size="small" type="danger" plain @click="approve(row, 'reject')">驳回</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane :label="`我发起的 (${mine.length})`" name="mine">
        <el-table :data="mine" size="small" empty-text="暂无发起的申请">
          <el-table-column label="我的班次" min-width="180"><template #default="{ row }">{{ shiftLabel(row.requesterShift) }}</template></el-table-column>
          <el-table-column label="对方" width="110"><template #default="{ row }">{{ row.targetEmployee?.name }}</template></el-table-column>
          <el-table-column label="对方班次" min-width="180"><template #default="{ row }">{{ shiftLabel(row.targetShift) }}</template></el-table-column>
          <el-table-column label="状态" width="110">
            <template #default="{ row }"><el-tag :type="statusTag(row.status)">{{ statusLabel(row.status) }}</el-tag></template>
          </el-table-column>
          <el-table-column label="操作" width="100" fixed="right">
            <template #default="{ row }">
              <el-button v-if="row.status === ShiftSwapStatus.PENDING" size="small" type="warning" plain @click="withdraw(row)">撤回</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="全部记录" name="all">
        <el-table :data="swaps" size="small" empty-text="暂无换班记录">
          <el-table-column type="expand">
            <template #default="{ row }">
              <el-timeline class="swap-timeline">
                <el-timeline-item
                  v-for="(event, index) in timelineOf(row)"
                  :key="index"
                  :timestamp="formatTime(event.time)"
                  :type="index === timelineOf(row).length - 1 ? 'primary' : ''"
                >
                  {{ event.title }}<small v-if="event.detail" class="timeline-detail"> {{ event.detail }}</small>
                </el-timeline-item>
              </el-timeline>
            </template>
          </el-table-column>
          <el-table-column label="发起人" width="110"><template #default="{ row }">{{ row.requester?.name }}</template></el-table-column>
          <el-table-column label="其班次" min-width="170"><template #default="{ row }">{{ shiftLabel(row.requesterShift) }}</template></el-table-column>
          <el-table-column label="对方" width="110"><template #default="{ row }">{{ row.targetEmployee?.name }}</template></el-table-column>
          <el-table-column label="对方班次" min-width="170"><template #default="{ row }">{{ shiftLabel(row.targetShift) }}</template></el-table-column>
          <el-table-column label="状态" width="110">
            <template #default="{ row }"><el-tag :type="statusTag(row.status)">{{ statusLabel(row.status) }}</el-tag></template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  approveShiftSwap,
  createShiftSwap,
  fetchShiftSwaps,
  fetchShifts,
  peerDecideShiftSwap,
  withdrawShiftSwap
} from '@/api/shift';
import { ShiftSwapStatus, ShiftSwapStatusLabel, ShiftTypeLabel, UserRole } from '@/constants/enums';
import { useAuthStore } from '@/stores/authStore';
import type { Shift, ShiftSwapRequest as SwapRequest, ShiftSwapStatusValue } from '@/types/shift';

const emit = defineEmits<{ changed: [] }>();
const auth = useAuthStore();
const myEmployeeId = computed(() => auth.user?.employeeId ?? null);
const canApprove = computed(() => auth.user?.role === UserRole.OWNER || auth.user?.role === UserRole.MANAGER);

const shifts = ref<Shift[]>([]);
const swaps = ref<SwapRequest[]>([]);
const submitting = ref(false);
const activeTab = ref('incoming');
const form = reactive<{ requesterShiftId?: number; targetShiftId?: number; reason: string }>({ reason: '' });

function isFuture(shift: Shift) {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (shift.date > today) return true;
  if (shift.date < today) return false;
  const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  return shift.startTime > nowTime;
}

const myShifts = computed(() => shifts.value.filter((shift) => shift.employeeId === myEmployeeId.value && isFuture(shift)));
const peerShifts = computed(() => {
  const mine = shifts.value.find((shift) => shift.id === form.requesterShiftId);
  if (!mine) return [];
  return shifts.value.filter((shift) => shift.storeId === mine.storeId && shift.employeeId !== myEmployeeId.value && isFuture(shift));
});

const incoming = computed(() => swaps.value.filter((item) => item.targetEmployeeId === myEmployeeId.value && item.status === ShiftSwapStatus.PENDING));
const awaitingApproval = computed(() => (canApprove.value ? swaps.value.filter((item) => item.status === ShiftSwapStatus.PEER_CONFIRMED) : []));
const mine = computed(() => swaps.value.filter((item) => item.requesterId === myEmployeeId.value));

function shiftLabel(shift?: Shift, withName = false) {
  if (!shift) return '-';
  const type = ShiftTypeLabel[shift.shiftType as keyof typeof ShiftTypeLabel] ?? shift.shiftType;
  const time = `${shift.date} ${type} ${String(shift.startTime).slice(0, 5)}-${String(shift.endTime).slice(0, 5)}`;
  return withName ? `${shift.employee?.name ?? `员工${shift.employeeId}`} · ${time}` : time;
}

function statusLabel(status: ShiftSwapStatusValue) {
  return ShiftSwapStatusLabel[status] ?? status;
}

function formatTime(time?: string | null) {
  if (!time) return '-';
  return time.replace('T', ' ').slice(0, 19);
}

function timelineOf(row: SwapRequest) {
  const events = [{ time: row.createdAt, title: `发起申请（${row.requester?.name ?? row.requesterId}）`, detail: row.reason ? `备注：${row.reason}` : '' }];
  if (row.confirmedAt) {
    const peerRejected = row.status === ShiftSwapStatus.REJECTED && !row.approvedAt;
    events.push({
      time: row.confirmedAt,
      title: peerRejected ? `对方拒绝（${row.confirmer?.username ?? '-'}）` : `对方确认（${row.confirmer?.username ?? '-'}）`,
      detail: ''
    });
  }
  if (row.approvedAt) {
    events.push({
      time: row.approvedAt,
      title: row.status === ShiftSwapStatus.APPROVED ? `审批通过（${row.approver?.username ?? '-'}）` : `审批驳回（${row.approver?.username ?? '-'}）`,
      detail: ''
    });
  }
  if (row.status === ShiftSwapStatus.WITHDRAWN) {
    events.push({ time: row.updatedAt, title: '发起人撤回', detail: '' });
  }
  return events;
}

function statusTag(status: ShiftSwapStatusValue) {
  return {
    [ShiftSwapStatus.PENDING]: 'warning',
    [ShiftSwapStatus.PEER_CONFIRMED]: 'primary',
    [ShiftSwapStatus.APPROVED]: 'success',
    [ShiftSwapStatus.REJECTED]: 'danger',
    [ShiftSwapStatus.WITHDRAWN]: 'info'
  }[status] as 'warning' | 'primary' | 'success' | 'danger' | 'info';
}

async function load() {
  const [shiftRes, swapRes] = await Promise.all([
    fetchShifts({ pageSize: 200 }) as Promise<{ data: { list: Shift[] } }>,
    fetchShiftSwaps({ pageSize: 200 }) as Promise<{ data: { list: SwapRequest[] } }>
  ]);
  shifts.value = shiftRes.data.list;
  swaps.value = swapRes.data.list;
}

async function submit() {
  if (!form.requesterShiftId || !form.targetShiftId || submitting.value) return;
  submitting.value = true;
  try {
    await createShiftSwap({ requesterShiftId: form.requesterShiftId, targetShiftId: form.targetShiftId, reason: form.reason || undefined });
    ElMessage.success('换班申请已提交，等待对方确认');
    form.targetShiftId = undefined;
    form.reason = '';
    await load();
    activeTab.value = 'mine';
  } finally {
    submitting.value = false;
  }
}

async function decide(row: SwapRequest, action: 'confirm' | 'reject') {
  await ElMessageBox.confirm(action === 'confirm' ? '确认后需店长/老板审批方可生效，是否确认换班？' : '确定拒绝该换班申请？', '换班确认', { type: 'warning' });
  await peerDecideShiftSwap(row.id, action);
  ElMessage.success(action === 'confirm' ? '已确认，等待审批' : '已拒绝');
  await load();
}

async function approve(row: SwapRequest, action: 'approve' | 'reject') {
  await ElMessageBox.confirm(action === 'approve' ? '通过后双方将立即互换班次，是否批准？' : '确定驳回该换班申请？', '审批确认', { type: 'warning' });
  await approveShiftSwap(row.id, action);
  ElMessage.success(action === 'approve' ? '已批准，班次已互换' : '已驳回');
  await load();
  emit('changed');
}

async function withdraw(row: SwapRequest) {
  await ElMessageBox.confirm('确定撤回该换班申请？', '撤回确认', { type: 'warning' });
  await withdrawShiftSwap(row.id);
  ElMessage.success('已撤回');
  await load();
}

onMounted(load);
defineExpose({ reload: load });
</script>

<style scoped>
.swap-box {
  display: grid;
  gap: 16px;
}

.swap-form {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.shift-select {
  width: 260px;
}

.reason-input {
  width: 200px;
}

.swap-timeline {
  padding: 8px 16px 0;
}

.timeline-detail {
  color: #697066;
  margin-left: 8px;
}
</style>
