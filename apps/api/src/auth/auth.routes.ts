import { Router } from 'express';
import type { AppDependencies } from '../context.js';
import { createDevBypassRouter } from './dev-bypass.routes.js';
import { createGoogleOAuthRouter } from './google-oauth.routes.js';
import { createSessionRouter } from './session.routes.js';

export function createAuthRouter(deps: AppDependencies): Router {
  const router = Router();

  router.use(createSessionRouter(deps));
  router.use(createGoogleOAuthRouter(deps));
  router.use(createDevBypassRouter(deps));

  return router;
}
