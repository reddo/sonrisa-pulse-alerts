import type { Request, Response } from 'express';
import type { RuntimeEnv } from '@sonrisa/shared';

export const OAUTH_STATE_COOKIE = 'sonrisa_oauth_state';
export const SESSION_TOKEN_HEADER = 'x-session-token';
const OAUTH_STATE_MAX_AGE_MS = 10 * 60 * 1000; // 10 minutes

export interface CookieManager {
  readonly sessionCookieName: string;
  setSession(res: Response, rawToken: string, expiresAt: Date): void;
  clearSession(res: Response): void;
  extractSessionToken(req: Request): string | undefined;
  hasSessionCookie(req: Request): boolean;
  setOAuthState(res: Response, state: string): void;
  extractOAuthState(req: Request): string | undefined;
  clearOAuthState(res: Response): void;
}

/**
 * Functional cookie manager factory centralizing HTTP cookie read/write/clear policies
 * across auth flows while deriving `secure` and cookie names from `RuntimeEnv`.
 */
export function createCookieManager(runtimeEnv: RuntimeEnv): CookieManager {
  const sessionCookieName = runtimeEnv.getSessionCookieName();

  return {
    sessionCookieName,

    setSession(res: Response, rawToken: string, expiresAt: Date): void {
      res.cookie(sessionCookieName, rawToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: runtimeEnv.isProduction(),
        expires: expiresAt,
        path: '/',
      });
    },

    clearSession(res: Response): void {
      res.clearCookie(sessionCookieName, { path: '/' });
    },

    extractSessionToken(req: Request): string | undefined {
      const fromCookie = req.cookies?.[sessionCookieName];
      if (typeof fromCookie === 'string' && fromCookie.trim().length > 0) {
        return fromCookie.trim();
      }
      const fromHeader = req.header(SESSION_TOKEN_HEADER);
      if (typeof fromHeader === 'string' && fromHeader.trim().length > 0) {
        return fromHeader.trim();
      }
      return undefined;
    },

    hasSessionCookie(req: Request): boolean {
      return Boolean(req.cookies?.[sessionCookieName]);
    },

    setOAuthState(res: Response, state: string): void {
      res.cookie(OAUTH_STATE_COOKIE, state, {
        httpOnly: true,
        sameSite: 'lax',
        secure: runtimeEnv.isProduction(),
        maxAge: OAUTH_STATE_MAX_AGE_MS,
        path: '/',
      });
    },

    extractOAuthState(req: Request): string | undefined {
      const val = req.cookies?.[OAUTH_STATE_COOKIE];
      return typeof val === 'string' && val.length > 0 ? val : undefined;
    },

    clearOAuthState(res: Response): void {
      res.clearCookie(OAUTH_STATE_COOKIE, { path: '/' });
    },
  };
}
