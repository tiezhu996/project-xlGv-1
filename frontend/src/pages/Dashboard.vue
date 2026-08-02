<template>
  <AppLayout>
    <div class="page-title">
      <div>
        <h1>经营仪表盘</h1>
        <p>收入、出勤、门店和待办的实时视图</p>
      </div>
      <el-button-group>
        <el-button type="primary" :icon="Plus">记账</el-button>
        <el-button :icon="Calendar">创建排班</el-button>
        <el-button :icon="User">员工入职</el-button>
      </el-button-group>
    </div>
    <div class="grid cols-3">
      <div class="panel metric" v-for="item in metrics" :key="item.label">
        <span>{{ item.label }}</span>
        <strong>{{ item.value }}</strong>
      </div>
    </div>
    <div class="grid cols-2 dash-grid">
      <div class="panel"><FinanceChart type="bar" title="收入支出对比" :labels="['1月','2月','3月','4月']" :values="[42,31,52,46]" /></div>
      <div class="panel"><FinanceChart type="pie" title="员工出勤率" :labels="['已打卡','未打卡']" :values="[attendance.checkedIn, Math.max(attendance.total - attendance.checkedIn, 0)]" /></div>
      <div class="panel"><FinanceChart type="bar" title="各门店营收 TOP" :labels="topStoreLabels" :values="topStoreValues" /></div>
      <div class="panel">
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
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { Calendar, Plus, User } from '@element-plus/icons-vue';
import AppLayout from '@/components/layout/AppLayout.vue';
import FinanceChart from '@/components/common/FinanceChart.vue';
import SwapTodoCard from '@/components/common/SwapTodoCard.vue';
import { fetchDashboardSummary } from '@/api/dashboard';
import { fetchSwapTodos } from '@/api/shift';
import { useSwapActions } from '@/hooks/useSwapActions';
import { usePermission } from '@/hooks/usePermission';
import type { SwapTodoItem } from '@/types/shift-swap';

const summary = ref<any>({});
const todos = ref<SwapTodoItem[]>([]);
const { isOwner, isManager } = usePermission();

const todoTitle = computed(() => {
  if (isOwner.value) return '待审批换班（全部门店）';
  if (isManager.value) return '本店待审批换班';
  return '待我确认的换班';
});

const metrics = computed(() => [
  { label: '员工总数', value: summary.value.metrics?.employeeCount ?? 0 },
  { label: '在职员工', value: summary.value.metrics?.activeEmployees ?? 0 },
  { label: '待审核财务', value: summary.value.metrics?.pendingTransactions ?? 0 }
]);
const attendance = computed(() => summary.value.attendance ?? { checkedIn: 0, total: 1 });
const topStoreLabels = computed(() => (summary.value.topStores ?? []).map((item: any) => item.store?.name ?? `门店 ${item.storeId}`));
const topStoreValues = computed(() => (summary.value.topStores ?? []).map((item: any) => Number(item.revenue)));

async function loadSummary() {
  const response = await fetchDashboardSummary() as { data: unknown };
  summary.value = response.data;
}

async function loadTodos() {
  const response = await fetchSwapTodos() as { data: SwapTodoItem[] };
  todos.value = response.data;
}

const { confirm, reject, approve, approveReject } = useSwapActions(loadTodos);

function onTodoConfirm(item: SwapTodoItem) {
  return confirm(item);
}
function onTodoReject(item: SwapTodoItem) {
  return reject(item);
}
function onTodoApprove(item: SwapTodoItem) {
  return approve(item);
}
function onTodoApproveReject(item: SwapTodoItem) {
  return approveReject(item);
}

onMounted(() => {
  void loadSummary();
  void loadTodos();
});
</script>

<style scoped>
.page-title p {
  color: #697066;
  margin: 8px 0 0;
}

.metric span {
  color: #697066;
}

.metric strong {
  display: block;
  margin-top: 10px;
  font-size: 34px;
}

.dash-grid {
  margin-top: 18px;
}
</style>
