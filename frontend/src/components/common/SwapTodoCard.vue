<template>
  <div class="todo-card">
    <div class="todo-header">
      <h3>{{ title }}</h3>
      <el-button text :icon="Refresh" @click="$emit('refresh')">刷新</el-button>
    </div>
    <el-empty v-if="!todos.length" description="暂无待办" :image-size="60" />
    <div v-else class="todo-list">
      <div v-for="item in todos" :key="item.id" class="todo-item">
        <div class="todo-main">
          <EmployeeAvatar :name="item.requester?.name ?? `员工${item.requesterId}`" :employee-no="item.requester?.employeeNo ?? 'EMP'" size="sm" />
          <div class="todo-detail">
            <p class="todo-line">
              <strong>{{ item.requester?.name ?? `员工${item.requesterId}` }}</strong>
              <span>的 {{ formatShift(item.requesterShift) }}</span>
              <el-icon><Right /></el-icon>
              <strong>{{ item.targetEmployee?.name ?? `员工${item.targetEmployeeId}` }}</strong>
              <span>的 {{ formatShift(item.targetShift) }}</span>
            </p>
            <small class="todo-time">发起于 {{ formatDate(item.createdAt) }}</small>
          </div>
        </div>
        <div class="todo-actions">
          <template v-if="isEmployee && item.status === 'PENDING'">
            <el-button size="small" type="success" @click="$emit('confirm', item)">确认</el-button>
            <el-button size="small" type="danger" @click="$emit('reject', item)">拒绝</el-button>
          </template>
          <template v-if="canApprove && item.status === 'PEER_CONFIRMED'">
            <el-button size="small" type="success" @click="$emit('approve', item)">通过</el-button>
            <el-button size="small" type="danger" @click="$emit('approve-reject', item)">驳回</el-button>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { Refresh, Right } from '@element-plus/icons-vue';
import EmployeeAvatar from '@/components/common/EmployeeAvatar.vue';
import type { SwapTodoItem } from '@/types/shift-swap';
import { usePermission } from '@/hooks/usePermission';

const props = defineProps<{ title: string; todos: SwapTodoItem[] }>();
defineEmits<{
  refresh: [];
  confirm: [item: SwapTodoItem];
  reject: [item: SwapTodoItem];
  approve: [item: SwapTodoItem];
  'approve-reject': [item: SwapTodoItem];
}>();

const { isOwner, isManager } = usePermission();
const isEmployee = computed(() => !isOwner.value && !isManager.value);
const canApprove = computed(() => isOwner.value || isManager.value);

function formatShift(shift?: { date: string; startTime: string; endTime: string } | null): string {
  if (!shift) return '-';
  return `${shift.date} ${shift.startTime}-${shift.endTime}`;
}

function formatDate(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return date.toLocaleString('zh-CN', { hour12: false });
}
</script>

<style scoped>
.todo-card {
  display: grid;
  gap: 12px;
}

.todo-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.todo-header h3 {
  margin: 0;
}

.todo-list {
  display: grid;
  gap: 10px;
}

.todo-item {
  padding: 12px;
  border: 1px solid #e6dfd0;
  border-radius: 8px;
  background: #faf7ef;
}

.todo-main {
  display: flex;
  gap: 12px;
  align-items: center;
}

.todo-detail {
  flex: 1;
  min-width: 0;
}

.todo-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 0;
}

.todo-time {
  color: #8a8476;
}

.todo-actions {
  margin-top: 10px;
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}
</style>
