<template>
  <div class="swap-todo">
    <el-empty v-if="!todos.length" description="暂无换班待办" :image-size="60" />
    <article v-for="item in todos" :key="item.id" class="todo-card">
      <div class="todo-main">
        <strong>{{ item.requester?.name }} ⇄ {{ item.targetEmployee?.name }}</strong>
        <span>{{ shiftLabel(item.requesterShift) }} ↔ {{ shiftLabel(item.targetShift) }}</span>
        <small>
          {{ item.store?.name }} · {{ statusLabel(item.status) }}
          <template v-if="item.reason"> · 备注：{{ item.reason }}</template>
        </small>
      </div>
      <div class="todo-actions">
        <template v-if="item.actions?.includes('confirm')">
          <el-button size="small" type="primary" :loading="acting === item.id" @click="act(item, 'confirm')">确认</el-button>
          <el-button size="small" type="danger" plain :loading="acting === item.id" @click="act(item, 'reject')">拒绝</el-button>
        </template>
        <template v-else-if="item.actions?.includes('approve')">
          <el-button size="small" type="success" :loading="acting === item.id" @click="act(item, 'approve')">通过</el-button>
          <el-button size="small" type="danger" plain :loading="acting === item.id" @click="act(item, 'reject')">驳回</el-button>
        </template>
        <el-tag v-else size="small" type="info">等待对方确认</el-tag>
      </div>
    </article>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { approveShiftSwap, fetchShiftSwapTodos, peerDecideShiftSwap } from '@/api/shift';
import { ShiftSwapStatusLabel, ShiftTypeLabel } from '@/constants/enums';
import type { Shift, ShiftSwapRequest as SwapRequest, ShiftSwapStatusValue } from '@/types/shift';

const emit = defineEmits<{ changed: [] }>();
const todos = ref<SwapRequest[]>([]);
const acting = ref<number | null>(null);

function shiftLabel(shift?: Shift) {
  if (!shift) return '-';
  const type = ShiftTypeLabel[shift.shiftType as keyof typeof ShiftTypeLabel] ?? shift.shiftType;
  return `${shift.date} ${type} ${String(shift.startTime).slice(0, 5)}-${String(shift.endTime).slice(0, 5)}`;
}

function statusLabel(status: ShiftSwapStatusValue) {
  return ShiftSwapStatusLabel[status] ?? status;
}

async function load() {
  const response = await fetchShiftSwapTodos() as { data: { list: SwapRequest[] } };
  todos.value = response.data.list;
}

async function act(item: SwapRequest, action: 'confirm' | 'reject' | 'approve') {
  acting.value = item.id;
  try {
    if (action === 'approve') {
      await approveShiftSwap(item.id, 'approve');
    } else if (item.actions?.includes('confirm')) {
      await peerDecideShiftSwap(item.id, action as 'confirm' | 'reject');
    } else {
      await approveShiftSwap(item.id, 'reject');
    }
    ElMessage.success({ confirm: '已确认', reject: '已拒绝/驳回', approve: '已批准，班次已互换' }[action]);
    await load();
    emit('changed');
  } finally {
    acting.value = null;
  }
}

onMounted(load);
defineExpose({ reload: load });
</script>

<style scoped>
.swap-todo {
  display: grid;
  gap: 10px;
}

.todo-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #f4f1ea;
}

.todo-main {
  display: grid;
  gap: 4px;
}

.todo-main small {
  color: #697066;
}

.todo-actions {
  flex-shrink: 0;
  display: flex;
  gap: 8px;
}
</style>
