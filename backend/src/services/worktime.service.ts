import { Op, type WhereOptions } from 'sequelize';
import { Shift, Employee, Store } from '../models/index.js';
import { worktimeShiftScope } from './scope.service.js';
import {
  MONTHLY_STANDARD_HOURS,
  estimatedWage,
  hourlyRate,
  monthRange,
  round2,
  shiftHours,
  toMonth
} from './worktime.rules.js';
import type { AuthUser } from '../types/request.js';

interface WorktimeQuery {
  storeId?: number;
  employeeId?: number;
  month?: string; // YYYY-MM
}

/**
 * 月度工时汇总：按实际班次起止逐人按月汇总（工时含换班后归属，
 * 因审批已原子互换 shift.employeeId，故按 employeeId 聚合即为换班后口径）。
 * 以月薪÷174 折算时薪，按实际工时估算当月工资，作为财务支出预览（不落库）。
 *
 * 数据范围（与待办同口径）：员工仅本人、店长仅本店、老板全部。
 * 范围由 worktimeShiftScope 决定且不可被查询参数放宽——查询参数只能在范围内进一步收窄。
 */
export async function getMonthlyWorktime(query: WorktimeQuery, user?: AuthUser) {
  // 附加的收窄条件（不覆盖角色范围，用 [Op.and] 叠加）
  const filters: WhereOptions[] = [];
  if (query.storeId) filters.push({ storeId: query.storeId });
  if (query.employeeId) filters.push({ employeeId: query.employeeId });
  if (query.month) {
    // 恰好覆盖该自然月首日至末日：date ∈ [start, nextStart)
    const { start, nextStart } = monthRange(query.month);
    filters.push({ date: { [Op.gte]: start, [Op.lt]: nextStart } });
  }

  const where: WhereOptions = { [Op.and]: [worktimeShiftScope(user), ...filters] };

  const shifts = await Shift.findAll({
    where,
    include: [
      { model: Employee, attributes: ['id', 'name', 'employeeNo', 'salary', 'storeId'] },
      { model: Store, attributes: ['id', 'name'] }
    ],
    order: [['date', 'ASC']]
  });

  // 分组键：employeeId + month
  const groups = new Map<
    string,
    {
      employeeId: number;
      employeeName: string;
      employeeNo: string;
      storeId: number | null;
      storeName: string | null;
      month: string;
      salary: number;
      totalHours: number;
      shiftCount: number;
    }
  >();

  for (const shift of shifts) {
    const month = toMonth(shift.date);
    const key = `${shift.employeeId}#${month}`;
    const employee = (shift as unknown as { Employee?: Employee }).Employee;
    const store = (shift as unknown as { Store?: Store }).Store;
    let group = groups.get(key);
    if (!group) {
      group = {
        employeeId: shift.employeeId,
        employeeName: employee?.name ?? `员工 ${shift.employeeId}`,
        employeeNo: employee?.employeeNo ?? '',
        storeId: shift.storeId,
        storeName: store?.name ?? null,
        month,
        salary: Number(employee?.salary ?? 0),
        totalHours: 0,
        shiftCount: 0
      };
      groups.set(key, group);
    }
    group.totalHours += shiftHours(shift);
    group.shiftCount += 1;
  }

  const list = Array.from(groups.values())
    .map((group) => {
      const totalHours = round2(group.totalHours);
      const rate = hourlyRate(group.salary);
      const wage = estimatedWage(group.salary, totalHours);
      return {
        employeeId: group.employeeId,
        employeeName: group.employeeName,
        employeeNo: group.employeeNo,
        storeId: group.storeId,
        storeName: group.storeName,
        month: group.month,
        salary: round2(group.salary),
        totalHours,
        shiftCount: group.shiftCount,
        hourlyRate: rate,
        estimatedWage: wage
      };
    })
    .sort((a, b) => (a.month === b.month ? b.totalHours - a.totalHours : a.month < b.month ? 1 : -1));

  const totalWage = round2(list.reduce((sum, item) => sum + item.estimatedWage, 0));
  const totalHours = round2(list.reduce((sum, item) => sum + item.totalHours, 0));

  return {
    standardHours: MONTHLY_STANDARD_HOURS,
    list,
    summary: {
      totalHours,
      // 估算工资合计，作为“财务支出预览”，仅预览不落库
      estimatedWageExpense: totalWage,
      peopleCount: new Set(list.map((item) => item.employeeId)).size
    }
  };
}
