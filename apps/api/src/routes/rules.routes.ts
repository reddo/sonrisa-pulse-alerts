import { Router } from 'express';
import type { AppDependencies } from '../context.ts';
import { createRequireAuth } from '../auth/middleware.ts';
import { createRulesCrudRouter } from './rules/rules-crud.routes.ts';
import { createRulesDispatchesRouter } from './rules/rules-dispatches.routes.ts';

export function createRulesRouter(deps: AppDependencies): Router {
  const router = Router();

  router.use(createRequireAuth(deps));
  router.use(createRulesDispatchesRouter(deps));
  router.use(createRulesCrudRouter(deps));

  return router;
}
