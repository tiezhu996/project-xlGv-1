<template>
  <AppLayout>
    <div class="page-title">
      <h1>排班管理</h1>
      <el-button-group>
        <el-button v-permission="['OWNER','MANAGER']" type="primary" :icon="Plus" @click="formVisible = true">创建排班</el-button>
        <el-button v-permission="['OWNER','MANAGER']" :icon="MagicStick" @click="autoPlan">自动排班</el-button>
      </el-button-group>
    </div>
    <div class="panel filters">
      <StoreSelector @change="(value) => filters.storeId = value as number" />
      <el-select v-model="filters.shiftType" placeholder="班次" clearable>
        <el-option v-for="(label, value) in ShiftTypeLabel" :key="value" :label="label" :value="value" />
      </el-select>
      <el-button @click="load">刷新</el-button>
    </div>
    <div class="panel week-board">
      <div v-for="day in weekDays" :key="day" class="day-col">
        <strong>{{ day }}</strong>
        <article v-for="shift in shifts.list.filter((item) => item.date.endsWith(day.slice(-2)))" :key="shift.id" draggable="true">
          <EmployeeAvatar :name="shift.employee?.name ?? `员工 ${shift.employeeId}`" :employee-no="shift.employee?.employeeNo ?? 'EMP'" size="sm" />
          <el-tag>{{ ShiftTypeLabel[shift.shiftType as keyof typeof ShiftTypeLabel] }}</el-tag>
          <small>{{ shift.startTime }} - {{ shift.endTime }}</small>
        </article>
      </div>
    </div>
    <div class="panel todo-panel">
      <SwapTodoCard
        :title="todoTitle"
        :todos="todos"
        @refresh="loadTodos"
        @confirm="onTodoConfirm"
        @reject="onTodoReject"
        @approve="onTodoApprove"
        @approve-reject="onTodoApproveReject"
      />
    </div>
    <div class="grid cols-2 lower">
      <div class="panel">
        <h2>换班申请</h2>
        <ShiftSwapRequest />
      </div>
      <div class="panel">
        <h2>排班统计</h2>
        <el-statistic title="本月预估工时" :value="shifts.list.length * 5" suffix="小时" />
        <router-link to="/schedule/work-hours" class="work-hours-link">查看工时与工资估算 →</router-link>
      </div>
    </div>
    <el-drawer v-model="formVisible" title="创建排班"><ScheduleForm @submit="save" /></el-drawer>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { MagicStick, Plus } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import AppLayout from '@/components/layout/AppLayout.vue';
import EmployeeAvatar from '@/components/common/EmployeeAvatar.vue';
import StoreSelector from '@/components/common/StoreSelector.vue';
import SwapTodoCard from '@/components/common/SwapTodoCard.vue';
import ScheduleForm from './ScheduleForm.vue';
import ShiftSwapRequest from './ShiftSwapRequest.vue';
import { ShiftTypeLabel } from '@/constants/enums';
import { createShift, autoGenerateShifts, fetchSwapTodos } from '@/api/shift';
import { useShiftStore } from '@/stores/shiftStore';
import { useSwapActions } from '@/hooks/useSwapActions';
import { usePermission } from '@/hooks/usePermission';
import type { SwapTodoItem } from '@/types/shift-swap';

const shifts = useShiftStore();
const filters = reactive<Record<string, unknown>>({});
const formVisible = ref(false);
const todos = ref<SwapTodoItem[]>([]);
const weekDays = ['06-15', '06-16', '06-17', '06-18', '06-19', '06-20', '06-21'];

const { isOwner, isManager } = usePermission();
const todoTitle = computed(() => {
  if (isOwner.value) return '待审批换班（全部门店）';
  if (isManager.value) return '本店待审批换班';
  return '待我确认的换班';
});

async function load() {
  await shifts.load(filters);
}

async function loadTodos() {
  const response = await fetchSwapTodos() as { data: SwapTodoItem[] };
  todos.value = response.data;
}

const { confirm, reject, approve, approveReject } = useSwapActions(loadTodos);
function onTodoConfirm(item: SwapTodoItem) { return confirm(item); }
function onTodoReject(item: SwapTodoItem) { return reject(item); }
function onTodoApprove(item: SwapTodoItem) { return approve(item); }
function onTodoApproveReject(item: SwapTodoItem) { return approveReject(item); }

async function save(payload: Record<string, unknown>) {
  await createShift(payload);
  formVisible.value = false;
  await load();
}

async function autoPlan() {
  await autoGenerateShifts({ storeId: Number(filters.storeId ?? 1), date: new Date().toISOString().slice(0, 10) });
  ElMessage.success('已生成排班方案');
  await load();
}

onMounted(() => {
  void load();
  void loadTodos();
});
</script>

<style scoped>
.filters {
  display: flex;
  gap: 12px;
  margin-bottom: 18px;
}

.week-board {
  display: grid;
  grid-template-columns: repeat(7, minmax(130px, 1fr));
  gap: 12px;
  overflow-x: auto;
}

.day-col {
  min-height: 260px;
  border-left: 1px solid #d9d2c4;
  padding-left: 12px;
}

article {
  margin-top: 12px;
  display: grid;
  gap: 8px;
  padding: 10px;
  border-radius: 8px;
  background: #f4f1ea;
}

.lower {
  margin-top: 18px;
}

.todo-panel {
  margin-top: 18px;
}

.work-hours-link {
  display: inline-block;
  margin-top: 12px;
  color: #8a6d3b;
  text-decoration: none;
}

.work-hours-link:hover {
  text-decoration: underline;
}
</style>
