<template>
  <div class="work-hours">
    <div class="wh-filters">
      <el-date-picker v-model="month" type="month" placeholder="月份" value-format="YYYY-MM" :clearable="false" @change="load" />
      <StoreSelector v-if="isOwner" @change="onStoreChange" />
      <el-select v-if="canFilterEmployee" v-model="employeeId" placeholder="员工" clearable filterable @change="load">
        <el-option v-for="emp in employees" :key="emp.id" :value="emp.id" :label="`${emp.name} (${emp.employeeNo})`" />
      </el-select>
    </div>
    <el-table :data="rows" size="small" empty-text="该月暂无班次" v-loading="loading">
      <el-table-column label="员工" min-width="120"><template #default="{ row }">{{ row.name }}<small class="emp-no"> {{ row.employeeNo }}</small></template></el-table-column>
      <el-table-column label="门店" min-width="110" prop="storeName" />
      <el-table-column label="实际工时" width="100" align="right"><template #default="{ row }">{{ row.hours.toFixed(2) }} h</template></el-table-column>
      <el-table-column label="时薪(月薪/174)" width="130" align="right"><template #default="{ row }">¥{{ row.hourlyRate.toFixed(2) }}</template></el-table-column>
      <el-table-column label="预估当月工资" width="130" align="right"><template #default="{ row }">¥{{ row.estimatedWage.toFixed(2) }}</template></el-table-column>
    </el-table>
    <div class="wh-footer">
      <el-alert type="warning" show-icon :closable="false"
        :title="`财务支出预览（估算，未落库）：${result.month} 合计 ${result.totals.hours.toFixed(2)} 小时，预估工资支出 ¥${result.totals.estimatedWage.toFixed(2)}`" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import StoreSelector from '@/components/common/StoreSelector.vue';
import { fetchEmployees } from '@/api/employee';
import { fetchWorkHours } from '@/api/shift';
import { UserRole } from '@/constants/enums';
import { useAuthStore } from '@/stores/authStore';
import type { Employee } from '@/types/employee';
import type { WorkHoursResult, WorkHoursRow } from '@/types/shift';

const auth = useAuthStore();
const isOwner = computed(() => auth.user?.role === UserRole.OWNER);
const canFilterEmployee = computed(() => isOwner.value || auth.user?.role === UserRole.MANAGER);

const now = new Date();
const month = ref(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
const storeId = ref<number>();
const employeeId = ref<number>();
const employees = ref<Employee[]>([]);
const rows = ref<WorkHoursRow[]>([]);
const loading = ref(false);
const result = ref<WorkHoursResult>({ month: month.value, standardHours: 174, list: [], totals: { hours: 0, estimatedWage: 0 } });

async function loadEmployees() {
  if (!canFilterEmployee.value) return;
  const response = await fetchEmployees({ pageSize: 100, ...(storeId.value ? { storeId: storeId.value } : {}) }) as { data: { list: Employee[] } };
  employees.value = response.data.list;
}

function onStoreChange(value: unknown) {
  storeId.value = value as number | undefined;
  employeeId.value = undefined;
  void loadEmployees();
  void load();
}

async function load() {
  loading.value = true;
  try {
    const params: Record<string, unknown> = { month: month.value };
    if (storeId.value) params.storeId = storeId.value;
    if (employeeId.value) params.employeeId = employeeId.value;
    const response = await fetchWorkHours(params) as { data: WorkHoursResult };
    result.value = response.data;
    rows.value = response.data.list;
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadEmployees();
  void load();
});
defineExpose({ reload: load });
</script>

<style scoped>
.work-hours {
  display: grid;
  gap: 12px;
}

.wh-filters {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.emp-no {
  color: #697066;
}

.wh-footer :deep(.el-alert__title) {
  font-size: 13px;
}
</style>
