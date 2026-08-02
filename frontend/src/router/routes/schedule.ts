export const scheduleRoutes = [
  { path: '/schedule', name: 'schedule', component: () => import('@/pages/schedule/ScheduleWeek.vue'), meta: { roles: ['OWNER', 'MANAGER', 'EMPLOYEE'] } },
  { path: '/schedule/work-hours', name: 'work-hours', component: () => import('@/pages/schedule/WorkHours.vue'), meta: { roles: ['OWNER', 'MANAGER', 'EMPLOYEE'] } }
];
