import { Router } from 'express';
import type { AppDependencies } from '../context.js';
import { createIntegrationDispatchesRouter } from './dispatches.routes.js';
import { createRequireServiceToken } from './service-token.middleware.js';

export { canReportOutcome, hasConsumeScopeForChannel } from './scopes.js';

export function createIntegrationsRouter(deps: AppDependencies): Router {
  const router = Router();

  router.use(createRequireServiceToken(deps));
  router.use(createIntegrationDispatchesRouter(deps));

  return router;
}
