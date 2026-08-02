/**
 * 换班闭环服务层测试。
 * 依赖本地 MySQL（默认 127.0.0.1:33064，root/root_pass），自动创建并重建 bizstarter_test 库。
 * 可用 TEST_DB_HOST/TEST_DB_PORT/TEST_DB_USER/TEST_DB_PASSWORD/TEST_DB_NAME 覆盖。
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

process.env.DB_HOST = process.env.TEST_DB_HOST ?? '127.0.0.1';
process.env.DB_PORT = process.env.TEST_DB_PORT ?? '33064';
process.env.DB_USER = process.env.TEST_DB_USER ?? 'root';
process.env.DB_PASSWORD = process.env.TEST_DB_PASSWORD ?? 'root_pass';
process.env.DB_NAME = process.env.TEST_DB_NAME ?? 'bizstarter_test';

import type { Sequelize } from 'sequelize';
import type { AuthUser } from '../src/types/request.js';

let sequelize: Sequelize;
let models: typeof import('../src/models/index.js');
let service: typeof import('../src/services/shift-swap.service.js');

const owner: AuthUser = { id: 1, username: 'owner', role: 'OWNER', employeeId: 10, storeId: 1 };
const manager: AuthUser = { id: 2, username: 'manager', role: 'MANAGER', employeeId: 11, storeId: 1 };
const outsiderManager: AuthUser = { id: 5, username: 'm2', role: 'MANAGER', employeeId: 15, storeId: 2 };
const empA: AuthUser = { id: 3, username: 'a', role: 'EMPLOYEE', employeeId: 12, storeId: 1 };
const empB: AuthUser = { id: 4, username: 'b', role: 'EMPLOYEE', employeeId: 13, storeId: 1 };
const empC2: AuthUser = { id: 6, username: 'c', role: 'EMPLOYEE', employeeId: 14, storeId: 2 };

function futureDate(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

const DAY = futureDate(7);

async function makeShift(employeeId: number, storeId: number, date: string, startTime: string, endTime: string) {
  return models.Shift.create({ employeeId, storeId, date, shiftType: 'MORNING', startTime, endTime, status: 'PENDING' });
}

async function expectHttpError(promise: Promise<unknown>, status: number) {
  await expect(promise).rejects.toMatchObject({ status });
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
  service = await import('../src/services/shift-swap.service.js');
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
  const base = { department: 'd', position: 'p', phone: '1', email: 'e@x.com', joinDate: '2026-01-01', status: 'ACTIVE' as const, salary: 100 };
  await models.Employee.create({ id: 10, employeeNo: 'E10', name: '老板', role: 'OWNER', storeId: 1, ...base });
  await models.Employee.create({ id: 11, employeeNo: 'E11', name: '店长', role: 'MANAGER', storeId: 1, ...base });
  await models.Employee.create({ id: 12, employeeNo: 'E12', name: '甲', role: 'EMPLOYEE', storeId: 1, ...base });
  await models.Employee.create({ id: 13, employeeNo: 'E13', name: '乙', role: 'EMPLOYEE', storeId: 1, ...base });
  await models.Employee.create({ id: 14, employeeNo: 'E14', name: '丙', role: 'EMPLOYEE', storeId: 2, ...base });
  await models.Employee.create({ id: 15, employeeNo: 'E15', name: '二店长', role: 'MANAGER', storeId: 2, ...base });
  const users = [
    { id: 1, username: 'owner', role: 'OWNER' as const, employeeId: 10, storeId: 1 },
    { id: 2, username: 'manager', role: 'MANAGER' as const, employeeId: 11, storeId: 1 },
    { id: 3, username: 'a', role: 'EMPLOYEE' as const, employeeId: 12, storeId: 1 },
    { id: 4, username: 'b', role: 'EMPLOYEE' as const, employeeId: 13, storeId: 1 },
    { id: 5, username: 'm2', role: 'MANAGER' as const, employeeId: 15, storeId: 2 },
    { id: 6, username: 'c', role: 'EMPLOYEE' as const, employeeId: 14, storeId: 2 }
  ];
  for (const user of users) await models.User.create({ ...user, passwordHash: 'x' });
});

describe('发起换班', () => {
  it('本人未来班次可发起，初始状态 PENDING', async () => {
    const mine = await makeShift(12, 1, DAY, '08:00:00', '12:00:00');
    const peer = await makeShift(13, 1, DAY, '14:00:00', '18:00:00');
    const { request, idempotent } = await service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id, reason: '有事' });
    expect(idempotent).toBe(false);
    expect(request.status).toBe('PENDING');
    expect(request.requesterId).toBe(12);
    expect(request.targetEmployeeId).toBe(13);
    expect(request.storeId).toBe(1);
  });

  it('重复提交幂等：返回同一申请，不产生新记录', async () => {
    const mine = await makeShift(12, 1, DAY, '08:00:00', '12:00:00');
    const peer = await makeShift(13, 1, DAY, '14:00:00', '18:00:00');
    const first = await service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id });
    const second = await service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id });
    expect(second.idempotent).toBe(true);
    expect(second.request.id).toBe(first.request.id);
    expect(await models.ShiftSwapRequest.count()).toBe(1);
  });

  it('仅可发起本人班次，否则 403', async () => {
    const others = await makeShift(13, 1, DAY, '08:00:00', '12:00:00');
    const peer = await makeShift(11, 1, DAY, '14:00:00', '18:00:00');
    await expectHttpError(service.createSwapRequest(empA, { requesterShiftId: others.id, targetShiftId: peer.id }), 403);
  });

  it('仅限同店同事班次，跨店 400', async () => {
    const mine = await makeShift(12, 1, DAY, '08:00:00', '12:00:00');
    const otherStore = await makeShift(14, 2, DAY, '14:00:00', '18:00:00');
    await expectHttpError(service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: otherStore.id }), 400);
  });

  it('已开始/过去班次不可换，400', async () => {
    const mine = await makeShift(12, 1, futureDate(-1), '08:00:00', '12:00:00');
    const peer = await makeShift(13, 1, DAY, '14:00:00', '18:00:00');
    await expectHttpError(service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id }), 400);
  });

  it('交换后与对方已有班次冲突，409', async () => {
    const mine = await makeShift(12, 1, DAY, '08:00:00', '12:00:00');
    const peer = await makeShift(13, 1, DAY, '14:00:00', '18:00:00');
    await makeShift(13, 1, DAY, '09:00:00', '11:00:00'); // 乙当天另一班次与甲的班次重叠
    await expectHttpError(service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id }), 409);
  });

  it('交换后与发起人已有班次冲突，409', async () => {
    const mine = await makeShift(12, 1, DAY, '08:00:00', '12:00:00');
    const peer = await makeShift(13, 1, DAY, '14:00:00', '18:00:00');
    await makeShift(12, 1, DAY, '15:00:00', '17:00:00'); // 甲当天另一班次与乙的班次重叠
    await expectHttpError(service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id }), 409);
  });

  it('同一班次存在进行中申请时不可重复发起，409', async () => {
    const mine = await makeShift(12, 1, DAY, '08:00:00', '12:00:00');
    const peer = await makeShift(13, 1, DAY, '14:00:00', '18:00:00');
    const other = await makeShift(13, 1, futureDate(8), '14:00:00', '18:00:00');
    await service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id });
    await expectHttpError(service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: other.id }), 409);
  });
});

describe('对方确认/拒绝', () => {
  async function setupPending() {
    const mine = await makeShift(12, 1, DAY, '08:00:00', '12:00:00');
    const peer = await makeShift(13, 1, DAY, '14:00:00', '18:00:00');
    const { request } = await service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id });
    return { mine, peer, request };
  }

  it('非对方本人确认 403，本人确认后流转 PEER_CONFIRMED', async () => {
    const { request } = await setupPending();
    await expectHttpError(service.peerDecideSwapRequest(empA, request.id, 'confirm'), 403);
    const updated = await service.peerDecideSwapRequest(empB, request.id, 'confirm');
    expect(updated?.status).toBe('PEER_CONFIRMED');
  });

  it('对方拒绝后进入终态 REJECTED，且不可再操作', async () => {
    const { request } = await setupPending();
    const rejected = await service.peerDecideSwapRequest(empB, request.id, 'reject');
    expect(rejected?.status).toBe('REJECTED');
    await expectHttpError(service.peerDecideSwapRequest(empB, request.id, 'confirm'), 409);
    await expectHttpError(service.approveSwapRequest(owner, request.id, 'approve'), 409);
    await expectHttpError(service.withdrawSwapRequest(empA, request.id), 409);
  });

  it('确认后同一对方位可重新发起新申请（终态释放幂等键）', async () => {
    const { mine, peer, request } = await setupPending();
    await service.peerDecideSwapRequest(empB, request.id, 'reject');
    const again = await service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id });
    expect(again.idempotent).toBe(false);
    expect(again.request.id).not.toBe(request.id);
  });
});

describe('撤回', () => {
  it('仅发起人可撤回，且仅 PENDING 可撤回', async () => {
    const mine = await makeShift(12, 1, DAY, '08:00:00', '12:00:00');
    const peer = await makeShift(13, 1, DAY, '14:00:00', '18:00:00');
    const { request } = await service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id });
    await expectHttpError(service.withdrawSwapRequest(empB, request.id), 403);
    const withdrawn = await service.withdrawSwapRequest(empA, request.id);
    expect(withdrawn?.status).toBe('WITHDRAWN');
    await expectHttpError(service.withdrawSwapRequest(empA, request.id), 409);
  });

  it('对方已确认后不可撤回', async () => {
    const mine = await makeShift(12, 1, DAY, '08:00:00', '12:00:00');
    const peer = await makeShift(13, 1, DAY, '14:00:00', '18:00:00');
    const { request } = await service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id });
    await service.peerDecideSwapRequest(empB, request.id, 'confirm');
    await expectHttpError(service.withdrawSwapRequest(empA, request.id), 409);
  });
});

describe('审批', () => {
  async function setupConfirmed() {
    const mine = await makeShift(12, 1, DAY, '08:00:00', '12:00:00');
    const peer = await makeShift(13, 1, DAY, '14:00:00', '18:00:00');
    const { request } = await service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id });
    await service.peerDecideSwapRequest(empB, request.id, 'confirm');
    return { mine, peer, request };
  }

  it('批准后事务内原子互换员工归属，状态 APPROVED，并写入审计', async () => {
    const { mine, peer, request } = await setupConfirmed();
    const approved = await service.approveSwapRequest(manager, request.id, 'approve');
    expect(approved.status).toBe('APPROVED');
    await mine.reload();
    await peer.reload();
    expect(mine.employeeId).toBe(13);
    expect(peer.employeeId).toBe(12);
    const audit = await models.AuditLog.findOne({ where: { action: 'SHIFT_SWAP_APPLIED' } });
    expect(audit).not.toBeNull();
    expect(JSON.parse(audit!.newValue!)).toMatchObject({ swapRequestId: request.id });
  });

  it('终态不可改：APPROVED 后任何操作均 409', async () => {
    const { request } = await setupConfirmed();
    await service.approveSwapRequest(manager, request.id, 'approve');
    await expectHttpError(service.approveSwapRequest(owner, request.id, 'approve'), 409);
    await expectHttpError(service.approveSwapRequest(owner, request.id, 'reject'), 409);
    await expectHttpError(service.peerDecideSwapRequest(empB, request.id, 'reject'), 409);
    await expectHttpError(service.withdrawSwapRequest(empA, request.id), 409);
  });

  it('仅本店店长或老板可审批：员工 403，外店店长 403', async () => {
    const { request } = await setupConfirmed();
    await expectHttpError(service.approveSwapRequest(empA, request.id, 'approve'), 403);
    await expectHttpError(service.approveSwapRequest(outsiderManager, request.id, 'approve'), 403);
    const approved = await service.approveSwapRequest(owner, request.id, 'approve');
    expect(approved.status).toBe('APPROVED');
  });

  it('PENDING 状态不可直接审批，409', async () => {
    const mine = await makeShift(12, 1, DAY, '08:00:00', '12:00:00');
    const peer = await makeShift(13, 1, DAY, '14:00:00', '18:00:00');
    const { request } = await service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id });
    await expectHttpError(service.approveSwapRequest(manager, request.id, 'approve'), 409);
  });

  it('审批驳回进入 REJECTED，班次归属不变', async () => {
    const { mine, peer, request } = await setupConfirmed();
    const rejected = await service.approveSwapRequest(manager, request.id, 'reject');
    expect(rejected?.status).toBe('REJECTED');
    await mine.reload();
    await peer.reload();
    expect(mine.employeeId).toBe(12);
    expect(peer.employeeId).toBe(13);
  });

  it('审批事务内复核：确认后新增冲突则拒绝执行且不互换', async () => {
    const { mine, peer, request } = await setupConfirmed();
    await makeShift(12, 1, DAY, '15:00:00', '17:00:00'); // 确认后甲新增与乙班次重叠的班次
    await expectHttpError(service.approveSwapRequest(manager, request.id, 'approve'), 409);
    await mine.reload();
    await peer.reload();
    expect(mine.employeeId).toBe(12);
    expect(peer.employeeId).toBe(13);
    const current = await models.ShiftSwapRequest.findByPk(request.id);
    expect(current?.status).toBe('PEER_CONFIRMED');
  });
});

describe('列表数据域', () => {
  it('员工仅见本人相关，店长仅见本店，老板可见全部', async () => {
    const mine = await makeShift(12, 1, DAY, '08:00:00', '12:00:00');
    const peer = await makeShift(13, 1, DAY, '14:00:00', '18:00:00');
    await service.createSwapRequest(empA, { requesterShiftId: mine.id, targetShiftId: peer.id });
    const cMine = await makeShift(14, 2, DAY, '08:00:00', '12:00:00');
    const cPeer = await makeShift(15, 2, DAY, '14:00:00', '18:00:00');
    await service.createSwapRequest(empC2, { requesterShiftId: cMine.id, targetShiftId: cPeer.id });

    expect((await service.listSwapRequests({}, empA)).total).toBe(1);
    expect((await service.listSwapRequests({}, empB)).total).toBe(1);
    expect((await service.listSwapRequests({}, manager)).total).toBe(1);
    expect((await service.listSwapRequests({}, owner)).total).toBe(2);
    expect((await service.listSwapRequests({}, outsiderManager)).total).toBe(1);
  });
});
