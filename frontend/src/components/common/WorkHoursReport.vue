<template>
  <div class="work-hours-box">
    <div class="report-filters">
      <el-date-picker
        v-model="selectedMonth"
        type="month"
        placeholder="选择月份"
        format="YYYY-MM"
        value-format="YYYY-MM"
        style="width: 150px"
        @change="load"
      />
      <StoreSelector v-if="canFilterStore" @change="(v) => { storeId = v as number; load(); }" />
      <el-select v-if="canFilterEmployee" v-model="employeeId" placeholder="全部员工" clearable style="width: 160px" @change="load">
        <el-option v-for="emp in employees" :key="emp.id" :label="emp.name" :value="emp.id" />
      </el-select>
      <el-button @click="load">刷新</el-button>
    </div>

    <div class="summary-cards">
      <div class="summary-item">
        <span>员工人数</span>
        <strong>{{ report?.summary.employeeCount ?? 0 }}</strong>
      </div>
      <div class="summary-item">
        <span>实际总工时</span>
        <strong>{{ report?.summary.totalHours ?? 0 }}<small> h</small></strong>
      </div>
      <div class="summary-item highlight">
        <span>预估工资支出</span>
        <strong>¥{{ formatMoney(report?.summary.totalEstimatedSalary ?? 0) }}</strong>
      </div>
      <div class="summary-item">
        <span>月标准工时</span>
        <strong>{{ report?.standardHours ?? 174 }}<small> h</small></strong>
      </div>
    </div>

    <el-alert
      title="以下工资支出为按实际工时与时薪（月薪÷174）折算的预估预览，不落库，仅供参考。"
      type="info"
      :closable="false"
      show-icon
    />

    <el-table :data="report?.rows ?? []" v-loading="loading" size="small" empty-text="暂无数据">
      <el-table-column label="员工" min-width="120">
        <template #default="{ row }">
          {{ row.employeeName }}
          <small class="muted">({{ row.employeeNo }})</small>
        </template>
      </el-table-column>
      <el-table-column prop="department" label="部门" width="100" />
      <el-table-column prop="shiftCount" label="上班天数" width="90" align="center" />
      <el-table-column prop="restCount" label="休息天数" width="90" align="center" />
      <el-table-column label="实际工时" width="100" align="center">
        <template #default="{ row }">
          <strong>{{ row.actualHours }}</strong> h
        </template>
      </el-table-column>
      <el-table-column label="月薪" width="110" align="right">
        <template #default="{ row }">¥{{ formatMoney(row.monthlySalary) }}</template>
      </el-table-column>
      <el-table-column label="时薪" width="100" align="right">
        <template #default="{ row }">¥{{ row.hourlyWage }}</template>
      </el-table-column>
      <el-table-column label="预估工资" width="120" align="right">
        <template #default="{ row }">
          <strong class="salary">¥{{ formatMoney(row.estimatedSalary) }}</strong>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import StoreSelector from '@/components/common/StoreSelector.vue';
import { fetchMonthlyWorkHours } from '@/api/operations';
import { fetchEmployees } from '@/api/employee';
import { usePermission } from '@/hooks/usePermission';
import type { WorkHoursReport } from '@/types/shift';

const { role } = usePermission();
const canFilterStore = role.value === 'OWNER';
const canFilterEmployee = role.value !== 'EMPLOYEE';

const selectedMonth = ref(new Date().toISOString().slice(0, 7));
const storeId = ref<number | undefined>();
const employeeId = ref<number | undefined>();
const report = ref<WorkHoursReport | null>(null);
const loading = ref(false);
const employees = ref<{ id: number; name: string }[]>([]);

function formatMoney(v: number): string {
  return v.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

async function loadEmployees() {
  if (!canFilterEmployee) return;
  try {
    const res = await fetchEmployees({ pageSize: 200 }) as { data: { list: { id: number; name: string }[] } };
    employees.value = res.data.list;
  } catch {
    // ignore
  }
}

async function load() {
  loading.value = true;
  try {
    const params: Record<string, unknown> = { month: selectedMonth.value };
    if (storeId.value) params.storeId = storeId.value;
    if (employeeId.value) params.employeeId = employeeId.value;
    const res = await fetchMonthlyWorkHours(params) as { data: WorkHoursReport };
    report.value = res.data;
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  loadEmployees();
  load();
});

defineExpose({ refresh: load });
</script>

<style scoped>
.work-hours-box {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.report-filters {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}

.summary-cards {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
}

.summary-item {
  background: #f4f1ea;
  border-radius: 8px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.summary-item span {
  color: #697066;
  font-size: 13px;
}

.summary-item strong {
  font-size: 24px;
}

.summary-item small {
  font-size: 14px;
  color: #999;
}

.summary-item.highlight {
  background: #e8f5e9;
}

.summary-item.highlight strong {
  color: #2e7d32;
}

.salary {
  color: #2e7d32;
}

.muted {
  color: #999;
}
</style>
