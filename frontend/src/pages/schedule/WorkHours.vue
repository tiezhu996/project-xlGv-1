<template>
  <AppLayout>
    <div class="page-title">
      <div>
        <h1>工时与工资估算</h1>
        <p>按实际班次起止时长逐人按月汇总，时薪 = 月薪 ÷ 174，工资估算仅作财务支出预览（不落库）</p>
      </div>
    </div>
    <div class="panel filters">
      <el-date-picker v-model="month" type="month" format="YYYY-MM" value-format="YYYY-MM" placeholder="选择月份" @change="load" />
      <StoreSelector v-if="canManage" @change="onStoreChange" />
      <el-select v-model="employeeId" placeholder="全部员工" clearable filterable style="width: 200px" @change="load">
        <el-option v-for="employee in employees" :key="employee.id" :label="employee.name" :value="employee.id" />
      </el-select>
      <el-button :icon="Refresh" @click="load">刷新</el-button>
    </div>

    <div class="grid cols-3">
      <div class="panel metric"><span>统计人数</span><strong>{{ summary.employeeCount }}</strong></div>
      <div class="panel metric"><span>总工时（小时）</span><strong>{{ summary.totalHours.toFixed(2) }}</strong></div>
      <div class="panel metric"><span>预估工资支出（元）</span><strong>{{ summary.totalEstimatedPayout.toFixed(2) }}</strong></div>
    </div>

    <div class="panel" style="margin-top: 18px">
      <el-table :data="list" v-loading="loading" stripe empty-text="暂无工时数据">
        <el-table-column label="员工" min-width="160">
          <template #default="{ row }">
            <EmployeeAvatar :name="row.employeeName" :employee-no="row.employeeNo" size="sm" />
          </template>
        </el-table-column>
        <el-table-column prop="totalHours" label="实际工时(小时)" width="140">
          <template #default="{ row }">{{ row.totalHours.toFixed(2) }}</template>
        </el-table-column>
        <el-table-column prop="shiftCount" label="出勤班次" width="100" />
        <el-table-column prop="restCount" label="休息班次" width="100" />
        <el-table-column prop="monthlySalary" label="月薪(元)" width="120">
          <template #default="{ row }">{{ row.monthlySalary.toFixed(2) }}</template>
        </el-table-column>
        <el-table-column prop="hourlyRate" label="时薪(元/h)" width="120">
          <template #default="{ row }">{{ row.hourlyRate.toFixed(2) }}</template>
        </el-table-column>
        <el-table-column prop="estimatedSalary" label="预估工资(元)" width="140">
          <template #default="{ row }">
            <strong>{{ row.estimatedSalary.toFixed(2) }}</strong>
          </template>
        </el-table-column>
      </el-table>
      <el-alert style="margin-top: 12px" title="工资为按实际工时的估算值，仅用于财务支出预览，不会写入财务流水。" type="info" :closable="false" show-icon />
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { Refresh } from '@element-plus/icons-vue';
import AppLayout from '@/components/layout/AppLayout.vue';
import EmployeeAvatar from '@/components/common/EmployeeAvatar.vue';
import StoreSelector from '@/components/common/StoreSelector.vue';
import { fetchWorkHoursSummary } from '@/api/shift';
import { fetchEmployees } from '@/api/employee';
import { usePermission } from '@/hooks/usePermission';
import type { WorkHoursRow } from '@/types/shift-swap';

const { isOwner, isManager } = usePermission();
const canManage = isOwner.value || isManager.value;

const now = new Date();
const month = ref(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
const storeId = ref<number | undefined>();
const employeeId = ref<number | undefined>();
const list = ref<WorkHoursRow[]>([]);
const loading = ref(false);
const employees = ref<Array<{ id: number; name: string }>>([]);

const summary = ref({ employeeCount: 0, totalHours: 0, totalEstimatedPayout: 0 });

function onStoreChange(value: number | number[] | undefined) {
  storeId.value = typeof value === 'number' ? value : undefined;
  void load();
}

async function loadEmployees() {
  const params: Record<string, unknown> = { pageSize: 100 };
  if (storeId.value) params.storeId = storeId.value;
  const response = await fetchEmployees(params) as { data: { list: Array<{ id: number; name: string }> } };
  employees.value = response.data.list;
}

async function load() {
  loading.value = true;
  try {
    const params: Record<string, unknown> = { month: month.value };
    if (storeId.value) params.storeId = storeId.value;
    if (employeeId.value) params.employeeId = employeeId.value;
    const response = await fetchWorkHoursSummary(params) as {
      data: { list: WorkHoursRow[]; summary: typeof summary.value };
    };
    list.value = response.data.list;
    summary.value = response.data.summary;
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  await loadEmployees();
  await load();
});
</script>

<style scoped>
.filters {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 18px;
}

.metric span {
  color: #697066;
}

.metric strong {
  display: block;
  margin-top: 10px;
  font-size: 30px;
}
</style>
