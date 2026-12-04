import { Router } from 'express';
import type { AppDependencies } from '../context.ts';
import { createIntegrationDispatchesRouter } from './dispatches.routes.ts';
import { createRequireServiceToken } from './service-token.middleware.ts';

export { canReportOutcome, hasConsumeScopeForChannel } from './scopes.ts';

export function createIntegrationsRouter(deps: AppDependencies): Router {
  const router = Router();

  router.use(createRequireServiceToken(deps));
  router.use(createIntegrationDispatchesRouter(deps));

  return router;
}
