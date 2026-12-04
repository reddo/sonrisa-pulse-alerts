import { Router } from 'express';
import type { AppDependencies } from '../context.ts';
import { createDevBypassRouter } from './dev-bypass.routes.ts';
import { createGoogleOAuthRouter } from './google-oauth.routes.ts';
import { createSessionRouter } from './session.routes.ts';

export function createAuthRouter(deps: AppDependencies): Router {
  const router = Router();

  router.use(createSessionRouter(deps));
  router.use(createGoogleOAuthRouter(deps));
  router.use(createDevBypassRouter(deps));

  return router;
}
