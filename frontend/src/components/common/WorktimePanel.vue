<template>
  <div class="worktime">
    <div class="filters">
      <StoreSelector @change="(value) => (filters.storeId = value as number | undefined)" />
      <el-select v-model="filters.employeeId" placeholder="员工" clearable filterable style="width: 160px">
        <el-option v-for="emp in employees" :key="emp.id" :label="emp.name" :value="emp.id" />
      </el-select>
      <el-date-picker
        v-model="filters.month"
        type="month"
        placeholder="选择月份"
        value-format="YYYY-MM"
        style="width: 150px"
      />
      <el-button type="primary" @click="load">查询</el-button>
    </div>

    <div class="summary">
      <el-statistic title="合计工时(小时)" :value="data.summary?.totalHours ?? 0" :precision="2" />
      <el-statistic title="估算工资支出(¥)" :value="data.summary?.estimatedWageExpense ?? 0" :precision="2" />
      <el-statistic title="涉及人数" :value="data.summary?.peopleCount ?? 0" />
    </div>
    <el-alert
      :title="`工资支出预览：按月薪÷${data.standardHours ?? 174}标准工时折算时薪 × 实际工时估算，仅预览不落库。`"
      type="warning"
      show-icon
      :closable="false"
    />

    <el-table :data="data.list ?? []" size="small" border empty-text="暂无工时数据">
      <el-table-column prop="month" label="月份" width="90" />
      <el-table-column label="员工" min-width="110">
        <template #default="{ row }">{{ row.employeeName }}<div class="muted">{{ row.employeeNo }}</div></template>
      </el-table-column>
      <el-table-column prop="storeName" label="门店" min-width="100" />
      <el-table-column label="实际工时" width="90">
        <template #default="{ row }">{{ row.totalHours.toFixed(2) }}</template>
      </el-table-column>
      <el-table-column prop="shiftCount" label="班次数" width="80" />
      <el-table-column label="月薪(¥)" width="100">
        <template #default="{ row }">{{ row.salary.toFixed(2) }}</template>
      </el-table-column>
      <el-table-column label="时薪(¥)" width="90">
        <template #default="{ row }">{{ row.hourlyRate.toFixed(2) }}</template>
      </el-table-column>
      <el-table-column label="估算工资(¥)" width="110">
        <template #default="{ row }">
          <strong>{{ row.estimatedWage.toFixed(2) }}</strong>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import StoreSelector from '@/components/common/StoreSelector.vue';
import { fetchMonthlyWorktime } from '@/api/worktime';
import { fetchEmployees } from '@/api/employee';
import type { WorktimeSummary } from '@/types/shift';

const data = ref<Partial<WorktimeSummary>>({ list: [], standardHours: 174 });
const employees = ref<{ id: number; name: string }[]>([]);
const filters = reactive<{ storeId?: number; employeeId?: number; month?: string }>({});

async function load() {
  const res = (await fetchMonthlyWorktime({
    storeId: filters.storeId,
    employeeId: filters.employeeId,
    month: filters.month
  })) as { data: WorktimeSummary };
  data.value = res.data;
}

async function loadEmployees() {
  const res = (await fetchEmployees({ pageSize: 100 })) as { data: { list: { id: number; name: string }[] } };
  employees.value = res.data.list;
}

defineExpose({ load });
onMounted(async () => {
  await Promise.all([loadEmployees(), load()]);
});
</script>

<style scoped>
.worktime {
  display: grid;
  gap: 14px;
}

.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.summary {
  display: flex;
  gap: 32px;
}

.muted {
  color: #909399;
  font-size: 12px;
}
</style>
