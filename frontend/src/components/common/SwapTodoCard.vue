<template>
  <div class="todo-card">
    <div class="todo-header">
      <h3>换班待办</h3>
      <el-tag v-if="todos.total > 0" type="danger" size="small">{{ todos.total }}</el-tag>
    </div>

    <div v-if="loading" v-loading="loading" class="todo-loading"></div>

    <template v-else>
      <section v-if="todos.pendingConfirmation.length" class="todo-section">
        <h4 class="todo-section-title">
          <el-tag type="warning" size="small">待我确认</el-tag>
          <span>{{ todos.pendingConfirmation.length }} 项</span>
        </h4>
        <div v-for="item in todos.pendingConfirmation" :key="item.id" class="todo-item">
          <div class="todo-item-info">
            <strong>{{ item.requester?.name ?? `员工${item.requesterId}` }}</strong>
            <span class="muted">申请与您换班</span>
            <small class="muted">
              {{ item.requesterShift?.date }} {{ item.requesterShift?.startTime }}-{{ item.requesterShift?.endTime }}
              ↔ {{ item.targetShift?.date }} {{ item.targetShift?.startTime }}-{{ item.targetShift?.endTime }}
            </small>
          </div>
          <div class="todo-item-actions">
            <el-button type="primary" size="small" :loading="actingId === item.id" @click="onConfirm(item)">确认</el-button>
            <el-button type="danger" size="small" plain @click="onReject(item)">拒绝</el-button>
          </div>
        </div>
      </section>

      <section v-if="todos.pendingApproval.length && canApprove" class="todo-section">
        <h4 class="todo-section-title">
          <el-tag type="primary" size="small">待我审批</el-tag>
          <span>{{ todos.pendingApproval.length }} 项</span>
        </h4>
        <div v-for="item in todos.pendingApproval" :key="item.id" class="todo-item">
          <div class="todo-item-info">
            <strong>{{ item.requester?.name ?? `员工${item.requesterId}` }}</strong>
            <span class="muted">↔ {{ item.targetEmployee?.name ?? `员工${item.targetEmployeeId}` }}</span>
            <small class="muted">
              {{ item.requesterShift?.date }} {{ item.requesterShift?.startTime }}-{{ item.requesterShift?.endTime }}
              ↔ {{ item.targetShift?.date }} {{ item.targetShift?.startTime }}-{{ item.targetShift?.endTime }}
            </small>
          </div>
          <div class="todo-item-actions">
            <el-button type="success" size="small" :loading="actingId === item.id" @click="onApprove(item)">审批通过</el-button>
          </div>
        </div>
      </section>

      <el-empty v-if="todos.total === 0" description="暂无待办" :image-size="60" />
    </template>

    <el-dialog v-model="rejectVisible" title="拒绝换班申请" width="400px">
      <el-input v-model="rejectReason" type="textarea" :rows="3" placeholder="拒绝原因（选填）" />
      <template #footer>
        <el-button @click="rejectVisible = false">取消</el-button>
        <el-button type="danger" :loading="actingId !== null" @click="confirmReject">确认拒绝</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="noteVisible" :title="noteDialogTitle" width="400px">
      <el-input v-model="actionNote" type="textarea" :rows="3" :placeholder="noteDialogPlaceholder" />
      <template #footer>
        <el-button @click="noteVisible = false">取消</el-button>
        <el-button type="primary" :loading="actingId !== null" @click="confirmActionNote">确认</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { fetchSwapTodos } from '@/api/operations';
import { confirmSwapRequest, rejectSwapRequest, approveSwapRequest } from '@/api/shift';
import { usePermission } from '@/hooks/usePermission';
import type { SwapTodos, ShiftSwapRequest } from '@/types/shift';

const emit = defineEmits<{ changed: [] }>();

const { can } = usePermission();
const canApprove = can(['OWNER', 'MANAGER']);

const todos = ref<SwapTodos>({ pendingConfirmation: [], pendingApproval: [], total: 0 });
const loading = ref(false);
const actingId = ref<number | null>(null);

const rejectVisible = ref(false);
const rejectReason = ref('');
const rejectingItem = ref<ShiftSwapRequest | null>(null);

const noteVisible = ref(false);
const actionNote = ref('');
const noteAction = ref<'confirm' | 'approve'>('confirm');
const noteItem = ref<ShiftSwapRequest | null>(null);

const noteDialogTitle = computed(() =>
  noteAction.value === 'confirm' ? '确认换班' : '审批换班'
);
const noteDialogPlaceholder = computed(() =>
  noteAction.value === 'confirm' ? '请输入确认备注（选填）' : '请输入审批意见（选填）'
);

async function load() {
  loading.value = true;
  try {
    const res = await fetchSwapTodos() as { data: SwapTodos };
    todos.value = res.data;
  } finally {
    loading.value = false;
  }
}

async function onConfirm(item: ShiftSwapRequest) {
  noteItem.value = item;
  noteAction.value = 'confirm';
  actionNote.value = '';
  noteVisible.value = true;
}

async function onReject(item: ShiftSwapRequest) {
  rejectingItem.value = item;
  rejectReason.value = '';
  rejectVisible.value = true;
}

async function onApprove(item: ShiftSwapRequest) {
  noteItem.value = item;
  noteAction.value = 'approve';
  actionNote.value = '';
  noteVisible.value = true;
}

async function confirmActionNote() {
  if (!noteItem.value) return;
  actingId.value = noteItem.value.id;
  try {
    if (noteAction.value === 'confirm') {
      await confirmSwapRequest(noteItem.value.id, { note: actionNote.value || undefined });
      ElMessage.success('已确认');
    } else {
      await approveSwapRequest(noteItem.value.id, { note: actionNote.value || undefined });
      ElMessage.success('审批通过');
    }
    noteVisible.value = false;
    await load();
    emit('changed');
  } catch {
    // handled
  } finally {
    actingId.value = null;
  }
}

async function confirmReject() {
  if (!rejectingItem.value) return;
  actingId.value = rejectingItem.value.id;
  try {
    await rejectSwapRequest(rejectingItem.value.id, { rejectReason: rejectReason.value || undefined });
    ElMessage.success('已拒绝');
    rejectVisible.value = false;
    await load();
    emit('changed');
  } catch {
    // handled
  } finally {
    actingId.value = null;
  }
}

onMounted(load);
defineExpose({ refresh: load });
</script>

<style scoped>
.todo-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.todo-header {
  display: flex;
  align-items: center;
  gap: 8px;
}

.todo-header h3 {
  margin: 0;
  font-size: 16px;
}

.todo-loading {
  min-height: 120px;
}

.todo-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.todo-section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 13px;
  color: #697066;
}

.todo-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 10px;
  background: #f4f1ea;
  border-radius: 8px;
}

.todo-item-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 13px;
}

.todo-item-info strong {
  font-size: 14px;
}

.todo-item-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

.muted {
  color: #999;
  font-size: 12px;
}
</style>
