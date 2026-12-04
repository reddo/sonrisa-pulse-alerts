import type { RuntimeEnv } from '@sonrisa/shared';
import type { DbClient, DbPool } from '@sonrisa/db';
import type { ApiRuntimeConfig } from './config.ts';
import type { CookieManager } from './auth/cookies.ts';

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
  isShuttingDown?: () => boolean;
  verifyGoogleAuthorizationCode?: (
    code: string,
    redirectUri: string,
  ) => Promise<VerifiedGoogleIdentity>;
}
