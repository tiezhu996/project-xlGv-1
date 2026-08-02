import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worktimeShiftScope } from './scope.service.js';
import type { AuthUser } from '../types/request.js';

const user = (over: Partial<AuthUser>): AuthUser => ({
  id: 1,
  username: 'u',
  role: 'EMPLOYEE',
  employeeId: 3,
  storeId: 1,
  ...over
});

test('worktimeShiftScope 员工仅本人班次（按 employeeId 过滤，不是整店）', () => {
  const scope = worktimeShiftScope(user({ role: 'EMPLOYEE', employeeId: 3, storeId: 1 }));
  assert.deepEqual(scope, { employeeId: 3 });
});

test('worktimeShiftScope 店长仅本店班次', () => {
  const scope = worktimeShiftScope(user({ role: 'MANAGER', storeId: 2 }));
  assert.deepEqual(scope, { storeId: 2 });
});

test('worktimeShiftScope 老板全部', () => {
  const scope = worktimeShiftScope(user({ role: 'OWNER' }));
  assert.deepEqual(scope, {});
});

test('worktimeShiftScope 未绑定员工/门店返回不匹配任何记录', () => {
  assert.deepEqual(worktimeShiftScope(user({ role: 'EMPLOYEE', employeeId: null })), { id: -1 });
  assert.deepEqual(worktimeShiftScope(user({ role: 'MANAGER', storeId: null })), { id: -1 });
  assert.deepEqual(worktimeShiftScope(undefined), { id: -1 });
});
