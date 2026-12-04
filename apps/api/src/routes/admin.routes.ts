import { Router } from 'express';
import type { AppDependencies } from '../context.ts';
import { createRequireAuth, requireWorkspaceAdmin } from '../auth/middleware.ts';
import { createChannelsAdminRouter } from './admin/channels.admin.ts';
import { createMembersAdminRouter } from './admin/members.admin.ts';
import { createServiceKeysAdminRouter } from './admin/service-keys.admin.ts';
import { createSimulatorAdminRouter } from './admin/simulator.admin.ts';
import { createSourcesAdminRouter } from './admin/sources.admin.ts';
import { createStatsAdminRouter } from './admin/stats.admin.ts';
import { createTopicsAdminRouter } from './admin/topics.admin.ts';

export function createAdminRouter(deps: AppDependencies): Router {
  const router = Router();

  router.use(createRequireAuth(deps), requireWorkspaceAdmin);

  router.use(createSourcesAdminRouter(deps));
  router.use(createTopicsAdminRouter(deps));
  router.use(createChannelsAdminRouter(deps));
  router.use(createMembersAdminRouter(deps));
  router.use(createServiceKeysAdminRouter(deps));
  router.use(createStatsAdminRouter(deps));
  router.use(createSimulatorAdminRouter(deps));

  return router;
}
