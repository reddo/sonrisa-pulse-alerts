import type { AuthenticatedUserSession, RuntimeEnv } from '@sonrisa/shared';
import type { DbClient, DbPool } from '@sonrisa/db';
import type { ApiRuntimeConfig } from './config.js';
import type { CookieManager } from './auth/cookies.js';

export interface VerifiedGoogleIdentity {
  email: string;
  emailVerified: boolean;
  googleSub: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface AuthenticatedServiceKey {
  id: string;
  name: string;
  scopes: string[];
  workspaceId: string | null;
}

export interface AppDependencies {
  db?: DbClient;
  pool?: DbPool;
  runtimeEnv: RuntimeEnv;
  cookies: CookieManager;
  runtimeConfig: ApiRuntimeConfig;
  verifyGoogleAuthorizationCode?: (
    code: string,
    redirectUri: string,
  ) => Promise<VerifiedGoogleIdentity>;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthenticatedUserSession;
      serviceKey?: AuthenticatedServiceKey;
    }
  }
}
