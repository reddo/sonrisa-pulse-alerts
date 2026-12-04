import { Router } from 'express';
import type { AppDependencies } from '../context.js';
import { createRequireAuth, requireWorkspaceAdmin } from '../auth/middleware.js';
import { createChannelsAdminRouter } from './admin/channels.admin.js';
import { createMembersAdminRouter } from './admin/members.admin.js';
import { createServiceKeysAdminRouter } from './admin/service-keys.admin.js';
import { createSimulatorAdminRouter } from './admin/simulator.admin.js';
import { createSourcesAdminRouter } from './admin/sources.admin.js';
import { createStatsAdminRouter } from './admin/stats.admin.js';
import { createTopicsAdminRouter } from './admin/topics.admin.js';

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
