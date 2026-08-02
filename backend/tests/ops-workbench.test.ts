/**
 * 运营工作台测试：换班待办（按角色过滤 + 可执行动作）、月度工时汇总、工资预览、换班时间线字段。
 * 独立测试库 bizstarter_test_ops，避免与其他测试文件并发冲突。
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

process.env.DB_HOST = process.env.TEST_DB_HOST ?? '127.0.0.1';
process.env.DB_PORT = process.env.TEST_DB_PORT ?? '33064';
process.env.DB_USER = process.env.TEST_DB_USER ?? 'root';
process.env.DB_PASSWORD = process.env.TEST_DB_PASSWORD ?? 'root_pass';
process.env.DB_NAME = process.env.TEST_DB_OPS_NAME ?? 'bizstarter_test_ops';

import type { Sequelize } from 'sequelize';
import type { AuthUser } from '../src/types/request.js';

let sequelize: Sequelize;
let models: typeof import('../src/models/index.js');
let swapService: typeof import('../src/services/shift-swap.service.js');
let shiftService: typeof import('../src/services/shift.service.js');

const owner: AuthUser = { id: 1, username: 'owner', role: 'OWNER', employeeId: 10, storeId: 1 };
const manager: AuthUser = { id: 2, username: 'manager', role: 'MANAGER', employeeId: 11, storeId: 1 };
const manager2: AuthUser = { id: 5, username: 'm2', role: 'MANAGER', employeeId: 15, storeId: 2 };
const empA: AuthUser = { id: 3, username: 'a', role: 'EMPLOYEE', employeeId: 12, storeId: 1 };
const empB: AuthUser = { id: 4, username: 'b', role: 'EMPLOYEE', employeeId: 13, storeId: 1 };

function futureDate(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

const BASE = futureDate(7); // 一周内，保证"未来未开始"
const MONTH = BASE.slice(0, 7);

async function makeShift(employeeId: number, storeId: number, date: string, startTime: string, endTime: string, shiftType: 'MORNING' | 'AFTERNOON' | 'NIGHT' | 'REST' = 'MORNING') {
  return models.Shift.create({ employeeId, storeId, date, shiftType, startTime, endTime, status: 'PENDING' });
}

beforeAll(async () => {
  const { Sequelize } = await import('sequelize');
  const admin = new Sequelize('', process.env.DB_USER!, process.env.DB_PASSWORD!, {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    dialect: 'mysql',
    logging: false
  });
  await admin.query(`CREATE DATABASE IF NOT EXISTS ${process.env.DB_NAME} CHARACTER SET utf8mb4`);
  await admin.close();

  ({ sequelize } = await import('../src/config/database.js'));
  models = await import('../src/models/index.js');
  swapService = await import('../src/services/shift-swap.service.js');
  shiftService = await import('../src/services/shift.service.js');
  await sequelize.sync({ force: true });
});

afterAll(async () => {
  await sequelize?.close();
});

beforeEach(async () => {
  await models.ShiftSwapRequest.destroy({ where: {}, force: true });
  await models.Shift.destroy({ where: {}, force: true });
  await models.AuditLog.destroy({ where: {}, force: true });
  await models.User.destroy({ where: {}, force: true });
  await models.Employee.destroy({ where: {}, force: true });
  await models.Store.destroy({ where: {}, force: true });
  await models.Store.create({ id: 1, name: '一店', address: 'addr', status: 'OPEN', phone: '1', businessHours: '9-22' });
  await models.Store.create({ id: 2, name: '二店', address: 'addr', status: 'OPEN', phone: '1', businessHours: '9-22' });
  const base = { department: 'd', position: 'p', phone: '1', email: 'e@x.com', joinDate: '2026-01-01', status: 'ACTIVE' as const };
  await models.Employee.create({ id: 10, employeeNo: 'E10', name: '老板', role: 'OWNER', storeId: 1, salary: 30000, ...base });
  await models.Employee.create({ id: 11, employeeNo: 'E11', name: '店长', role: 'MANAGER', storeId: 1, salary: 17400, ...base });
  await models.Employee.create({ id: 12, employeeNo: 'E12', name: '甲', role: 'EMPLOYEE', storeId: 1, salary: 17400, ...base });
  await models.Employee.create({ id: 13, employeeNo: 'E13', name: '乙', role: 'EMPLOYEE', storeId: 1, salary: 8700, ...base });
  await models.Employee.create({ id: 14, employeeNo: 'E14', name: '丙', role: 'EMPLOYEE', storeId: 2, salary: 17400, ...base });
  await models.Employee.create({ id: 15, employeeNo: 'E15', name: '二店长', role: 'MANAGER', storeId: 2, salary: 17400, ...base });
  const users = [
    { id: 1, username: 'owner', role: 'OWNER' as const, employeeId: 10, storeId: 1 },
    { id: 2, username: 'manager', role: 'MANAGER' as const, employeeId: 11, storeId: 1 },
    { id: 3, username: 'a', role: 'EMPLOYEE' as const, employeeId: 12, storeId: 1 },
    { id: 4, username: 'b', role: 'EMPLOYEE' as const, employeeId: 13, storeId: 1 },
    { id: 5, username: 'm2', role: 'MANAGER' as const, employeeId: 15, storeId: 2 }
  ];
  for (const user of users) await models.User.create({ ...user, passwordHash: 'x' });
});

describe('换班待办（按角色过滤）', () => {
  async function createPending() {
    const mine = await makeShift(12, 1, BASE, '08:00:00', '12:00:00');
    const peer = await makeShift(13, 1, BASE, '14:00:00', '18:00:00');
    const { request } = await swapService.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id, reason: '调休' });
    return request;
  }

  it('员工：仅见待自己确认的申请，可执行 confirm/reject', async () => {
    await createPending();
    const todos = await swapService.listSwapTodos(empB);
    expect(todos.total).toBe(1);
    expect(todos.list[0].actions).toEqual(['confirm', 'reject']);
    expect((await swapService.listSwapTodos(empA)).total).toBe(0);
  });

  it('店长：本店待审批（对方确认后出现），可执行 approve/reject', async () => {
    const request = await createPending();
    expect((await swapService.listSwapTodos(manager)).total).toBe(0);
    await swapService.peerDecideSwapRequest(empB, request.id, 'confirm');
    const todos = await swapService.listSwapTodos(manager);
    expect(todos.total).toBe(1);
    expect(todos.list[0].actions).toEqual(['approve', 'reject']);
  });

  it('老板：可见全部进行中申请，仅待审批单可执行动作', async () => {
    const request = await createPending();
    let todos = await swapService.listSwapTodos(owner);
    expect(todos.total).toBe(1);
    expect(todos.list[0].actions).toEqual([]);
    await swapService.peerDecideSwapRequest(empB, request.id, 'confirm');
    todos = await swapService.listSwapTodos(owner);
    expect(todos.list[0].actions).toEqual(['approve', 'reject']);
  });

  it('店长待办隔离门店：外店店长不可见', async () => {
    const request = await createPending();
    await swapService.peerDecideSwapRequest(empB, request.id, 'confirm');
    expect((await swapService.listSwapTodos(manager2)).total).toBe(0);
  });
});

describe('月度工时与工资预览', () => {
  async function seedShifts() {
    await makeShift(12, 1, BASE, '08:00:00', '12:00:00'); // 甲 4h
    await makeShift(12, 1, BASE, '14:00:00', '18:30:00', 'AFTERNOON'); // 甲 4.5h
    await makeShift(12, 1, BASE, '00:00:00', '00:00:00', 'REST'); // 甲 休息计 0
    await makeShift(13, 1, BASE, '09:00:00', '17:30:00'); // 乙 8.5h
    await makeShift(14, 2, BASE, '10:00:00', '14:00:00'); // 丙(二店) 4h
    const lastMonth = new Date();
    lastMonth.setMonth(lastMonth.getMonth() - 1);
    const outOfMonth = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, '0')}-15`;
    await makeShift(12, 1, outOfMonth, '08:00:00', '10:00:00'); // 上月班次不计入
  }

  it('逐人按月汇总：时长两位小数、REST 计 0、时薪=月薪/174、工资=工时×时薪', async () => {
    await seedShifts();
    const result = await shiftService.getWorkHours({ month: MONTH }, owner);
    expect(result.standardHours).toBe(174);
    expect(result.list).toHaveLength(3);
    const [a, b, c] = [12, 13, 14].map((id) => result.list.find((row: { employeeId: number }) => row.employeeId === id)!);
    expect(a.hours).toBe(8.5);
    expect(a.hourlyRate).toBe(100);
    expect(a.estimatedWage).toBe(850);
    expect(b.hours).toBe(8.5);
    expect(b.hourlyRate).toBe(50);
    expect(b.estimatedWage).toBe(425);
    expect(c.hours).toBe(4);
    expect(c.estimatedWage).toBe(400);
    expect(result.totals.hours).toBe(21);
    expect(result.totals.estimatedWage).toBe(1675);
  });

  it('支持按店/按人筛选', async () => {
    await seedShifts();
    const byStore = await shiftService.getWorkHours({ month: MONTH, storeId: 2 }, owner);
    expect(byStore.list.map((row: { employeeId: number }) => row.employeeId)).toEqual([14]);
    const byEmployee = await shiftService.getWorkHours({ month: MONTH, employeeId: 13 }, owner);
    expect(byEmployee.list).toHaveLength(1);
    expect(byEmployee.list[0].employeeId).toBe(13);
  });

  it('数据域：店长仅本店、员工仅本人', async () => {
    await seedShifts();
    const forManager = await shiftService.getWorkHours({ month: MONTH }, manager);
    expect(forManager.list.map((row: { employeeId: number }) => row.employeeId).sort()).toEqual([12, 13]);
    const forEmployee = await shiftService.getWorkHours({ month: MONTH }, empA);
    expect(forEmployee.list).toHaveLength(1);
    expect(forEmployee.list[0].employeeId).toBe(12);
  });

  it('换班批准后工时按新归属统计，待办同时清零', async () => {
    const mine = await makeShift(12, 1, BASE, '08:00:00', '12:00:00'); // 4h
    const peer = await makeShift(13, 1, BASE, '14:00:00', '18:00:00'); // 4h
    const { request } = await swapService.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id });
    await swapService.peerDecideSwapRequest(empB, request.id, 'confirm');
    expect((await swapService.listSwapTodos(manager)).total).toBe(1); // 审批前店长有待办
    await swapService.approveSwapRequest(manager, request.id, 'approve');
    expect((await swapService.listSwapTodos(manager)).total).toBe(0); // 审批后立即清零
    expect((await swapService.listSwapTodos(owner)).total).toBe(0);
    const result = await shiftService.getWorkHours({ month: MONTH }, owner);
    const a = result.list.find((row: { employeeId: number }) => row.employeeId === 12);
    const b = result.list.find((row: { employeeId: number }) => row.employeeId === 13);
    expect(a?.hours).toBe(4);
    expect(b?.hours).toBe(4);
    expect(b?.estimatedWage).toBe(200); // 乙时薪 50 × 4h
  });

  it('待办与工时同口径：店长两端均仅见本店', async () => {
    await makeShift(12, 1, BASE, '08:00:00', '12:00:00');
    await makeShift(14, 2, BASE, '08:00:00', '12:00:00'); // 二店工时
    const mine = await makeShift(13, 1, BASE, '14:00:00', '18:00:00');
    const peer = await makeShift(11, 1, BASE, '19:00:00', '23:00:00');
    const { request } = await swapService.createSwapRequest(empB, { requesterShiftId: mine.id, targetShiftId: peer.id });
    await swapService.peerDecideSwapRequest(manager, request.id, 'confirm'); // 一店待审批
    const cMine = await makeShift(14, 2, BASE, '14:00:00', '18:00:00');
    const cPeer = await makeShift(15, 2, BASE, '19:00:00', '23:00:00');
    const empC2: AuthUser = { id: 6, username: 'c', role: 'EMPLOYEE', employeeId: 14, storeId: 2 };
    await models.User.create({ id: 6, username: 'c', role: 'EMPLOYEE', employeeId: 14, storeId: 2, passwordHash: 'x' });
    const { request: request2 } = await swapService.createSwapRequest(empC2, { requesterShiftId: cMine.id, targetShiftId: cPeer.id });
    await swapService.peerDecideSwapRequest(manager2, request2.id, 'confirm'); // 二店待审批

    const todos = await swapService.listSwapTodos(manager);
    expect(todos.total).toBe(1);
    expect(todos.list[0].storeId).toBe(1);
    const hours = await shiftService.getWorkHours({ month: MONTH }, manager);
    expect(hours.list.map((row: { employeeId: number }) => row.employeeId).sort()).toEqual([11, 12, 13]); // 仅本店，不含二店丙(14)
  });

  it('跨天班次按实际时长折算', async () => {
    await makeShift(12, 1, BASE, '22:00:00', '02:00:00', 'NIGHT');
    const result = await shiftService.getWorkHours({ month: MONTH }, owner);
    expect(result.list[0].hours).toBe(4);
  });

  it('非法月份格式 400（不静默偏移），缺省取当月，工资预览不落库', async () => {
    await seedShifts();
    await expect(shiftService.getWorkHours({ month: 'not-a-month' }, owner)).rejects.toMatchObject({ status: 400 });
    await expect(shiftService.getWorkHours({ month: '2026-8' }, owner)).rejects.toMatchObject({ status: 400 });
    await expect(shiftService.getWorkHours({ month: '2026-13' }, owner)).rejects.toMatchObject({ status: 400 });
    const now = new Date();
    const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const result = await shiftService.getWorkHours({}, owner);
    expect(result.month).toBe(current);
    expect(await models.Transaction.count()).toBe(0);
  });

  it('跨天班次 22:00-06:00 计 8 小时，休息仍计 0', async () => {
    await makeShift(12, 1, BASE, '22:00:00', '06:00:00', 'NIGHT');
    await makeShift(12, 1, BASE, '00:00:00', '00:00:00', 'REST');
    const result = await shiftService.getWorkHours({ month: MONTH }, owner);
    expect(result.list).toHaveLength(1);
    expect(result.list[0].hours).toBe(8);
  });

  it('自然月恰好覆盖首日至末日：不偏移不截断', async () => {
    await makeShift(12, 1, '2026-08-01', '08:00:00', '10:00:00'); // 首日 2h 计入
    await makeShift(12, 1, '2026-08-31', '08:00:00', '10:00:00'); // 末日 2h 计入
    await makeShift(12, 1, '2026-07-31', '08:00:00', '10:00:00'); // 上月末 排除
    await makeShift(12, 1, '2026-09-01', '08:00:00', '10:00:00'); // 下月首 排除
    const august = await shiftService.getWorkHours({ month: '2026-08' }, owner);
    expect(august.list).toHaveLength(1);
    expect(august.list[0].hours).toBe(4);
    const july = await shiftService.getWorkHours({ month: '2026-07' }, owner);
    expect(july.list[0].hours).toBe(2);
    const september = await shiftService.getWorkHours({ month: '2026-09' }, owner);
    expect(september.list[0].hours).toBe(2);
  });

  it('月末跨天班次全时段计入起始月，次月不重复计入', async () => {
    await makeShift(13, 1, '2026-08-31', '22:00:00', '06:00:00', 'NIGHT'); // 8h 全计入 8 月
    await makeShift(13, 1, '2026-09-01', '08:00:00', '10:00:00'); // 9 月自身 2h
    const august = await shiftService.getWorkHours({ month: '2026-08' }, owner);
    expect(august.list[0].hours).toBe(8);
    const september = await shiftService.getWorkHours({ month: '2026-09' }, owner);
    expect(september.list[0].hours).toBe(2);
  });

  it('闰年二月覆盖 02-01 至 02-29', async () => {
    await makeShift(12, 1, '2024-02-01', '08:00:00', '10:00:00');
    await makeShift(12, 1, '2024-02-29', '08:00:00', '10:00:00');
    await makeShift(12, 1, '2024-03-01', '08:00:00', '10:00:00'); // 排除
    const range = shiftService.resolveMonthRange('2024-02');
    expect(range.endDate).toBe('2024-02-29');
    const result = await shiftService.getWorkHours({ month: '2024-02' }, owner);
    expect(result.list[0].hours).toBe(4);
  });
});

describe('换班时间线字段', () => {
  it('列表返回确认/审批操作人与时间，终态可还原时间线', async () => {
    const mine = await makeShift(12, 1, BASE, '08:00:00', '12:00:00');
    const peer = await makeShift(13, 1, BASE, '14:00:00', '18:00:00');
    const { request } = await swapService.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id, reason: '家中急事' });
    await swapService.peerDecideSwapRequest(empB, request.id, 'confirm');
    await swapService.approveSwapRequest(manager, request.id, 'approve');

    const { list } = await swapService.listSwapRequests({}, owner);
    expect(list).toHaveLength(1);
    const item = list[0] as unknown as Record<string, unknown>;
    expect(item.reason).toBe('家中急事');
    expect(item.createdAt).toBeTruthy();
    expect(item.confirmedAt).toBeTruthy();
    expect(item.approvedAt).toBeTruthy();
    expect((item.confirmer as { username: string }).username).toBe('b');
    expect((item.approver as { username: string }).username).toBe('manager');
    expect((item.store as { name: string }).name).toBe('一店');
  });
});
