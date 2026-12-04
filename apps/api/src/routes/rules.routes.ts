import { Router } from 'express';
import type { AppDependencies } from '../context.js';
import { createRequireAuth } from '../auth/middleware.js';
import { createRulesCrudRouter } from './rules/rules-crud.routes.js';
import { createRulesDispatchesRouter } from './rules/rules-dispatches.routes.js';

export function createRulesRouter(deps: AppDependencies): Router {
  const router = Router();

  router.use(createRequireAuth(deps));
  router.use(createRulesDispatchesRouter(deps));
  router.use(createRulesCrudRouter(deps));

  return router;
}
