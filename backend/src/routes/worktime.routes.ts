import { Router } from 'express';
import * as controller from '../controllers/worktime.controller.js';

export const worktimeRoutes = Router();

// 月度工时汇总与工资估算（财务支出预览，不落库）；支持 storeId/employeeId/month 筛选，按数据范围过滤
worktimeRoutes.get('/monthly', controller.monthly);
