import { describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { ENV_KEYS, NODE_ENVIRONMENTS, RuntimeEnv } from '@sonrisa/shared';
import { createCookieManager } from '../src/auth/cookies.ts';
import {
  AccessNotProvisionedError,
  isDevAuthBypassAllowed,
} from '../src/auth/session.service.ts';
import { API_ERROR_CODES, ApiError } from '../src/errors/api-error.ts';
import { createApiErrorHandler } from '../src/errors/error-handler.ts';
import {
  canReportOutcome,
  hasConsumeScopeForChannel,
} from '../src/integrations/integrations.routes.ts';
import { validateRequest } from '../src/middleware/validate-request.ts';

describe('@sonrisa/api RuntimeEnv, createCookieManager, validateRequest & scope guards', () => {
  it('evaluates environment constants and blocks AUTH_DEV_BYPASS in production via RuntimeEnv', () => {
    const devEnv = RuntimeEnv.from({
      [ENV_KEYS.NODE_ENV]: NODE_ENVIRONMENTS.DEVELOPMENT,
      [ENV_KEYS.AUTH_DEV_BYPASS]: 'true',
    });
    expect(devEnv.isDevelopment()).toBe(true);
    expect(devEnv.isProduction()).toBe(false);
    expect(devEnv.isDevAuthBypassAllowed()).toBe(true);

    const prodEnv = RuntimeEnv.from({
      [ENV_KEYS.NODE_ENV]: NODE_ENVIRONMENTS.PRODUCTION,
      [ENV_KEYS.AUTH_DEV_BYPASS]: 'true',
    });
    expect(prodEnv.isProduction()).toBe(true);
    expect(prodEnv.isDevAuthBypassAllowed()).toBe(false);
    expect(isDevAuthBypassAllowed(prodEnv)).toBe(false);
  });

  it('sets secure cookie flag strictly from RuntimeEnv.isProduction() via createCookieManager', () => {
    const resSpy = { cookie: vi.fn(), clearCookie: vi.fn() } as unknown as Response;
    const expires = new Date('2027-01-01T00:00:00Z');

    const devCookies = createCookieManager(
      RuntimeEnv.from({ [ENV_KEYS.NODE_ENV]: NODE_ENVIRONMENTS.DEVELOPMENT }),
    );
    devCookies.setSession(resSpy, 'spa_sess_dev', expires);
    expect(resSpy.cookie).toHaveBeenLastCalledWith(
      'sonrisa_session',
      'spa_sess_dev',
      expect.objectContaining({ secure: false, httpOnly: true, sameSite: 'lax' }),
    );

    const prodCookies = createCookieManager(
      RuntimeEnv.from({ [ENV_KEYS.NODE_ENV]: NODE_ENVIRONMENTS.PRODUCTION }),
    );
    prodCookies.setSession(resSpy, 'spa_sess_prod', expires);
    expect(resSpy.cookie).toHaveBeenLastCalledWith(
      'sonrisa_session',
      'spa_sess_prod',
      expect.objectContaining({ secure: true, httpOnly: true, sameSite: 'lax' }),
    );

    const reqMock = {
      cookies: { sonrisa_session: 'spa_sess_abc' },
      header: () => undefined,
    } as unknown as Request;
    expect(prodCookies.extractSessionToken(reqMock)).toBe('spa_sess_abc');
  });

  it('enforces per-channel consume & report scopes for independent integration tokens', () => {
    const emailScopes = ['integrations:consume:email', 'integrations:report'];
    expect(hasConsumeScopeForChannel(emailScopes, 'email')).toBe(true);
    expect(hasConsumeScopeForChannel(emailScopes, 'slack')).toBe(false);
    expect(canReportOutcome(emailScopes, 'email')).toBe(true);

    const wildcardScopes = ['integrations:consume:*'];
    expect(hasConsumeScopeForChannel(wildcardScopes, 'slack')).toBe(true);
    expect(hasConsumeScopeForChannel(wildcardScopes, 'teams')).toBe(true);
    expect(canReportOutcome(wildcardScopes, 'teams')).toBe(true);
  });

  it('normalizes ApiError, ZodError (with Zod 4 fieldErrors), AccessNotProvisionedError, and masks 500s in production', () => {
    const createMockRes = () => {
      const json = vi.fn();
      const status = vi.fn(() => ({ json }));
      return { res: { status } as unknown as Response, status, json };
    };
    const req = { method: 'GET', originalUrl: '/api/v1/auth/google' } as Request;
    const next = vi.fn() as unknown as NextFunction;

    const prodHandler = createApiErrorHandler(
      RuntimeEnv.from({ [ENV_KEYS.NODE_ENV]: NODE_ENVIRONMENTS.PRODUCTION }),
      { error: vi.fn() },
    );

    // 1. Typed ApiError (e.g., GOOGLE_OAUTH_NOT_CONFIGURED -> 503)
    const r1 = createMockRes();
    prodHandler.handle(
      ApiError.serviceUnavailable(
        API_ERROR_CODES.GOOGLE_OAUTH_NOT_CONFIGURED,
        'OAuth credentials missing',
      ),
      req,
      r1.res,
      next,
    );
    expect(r1.status).toHaveBeenCalledWith(503);
    expect(r1.json).toHaveBeenCalledWith({
      code: 'GOOGLE_OAUTH_NOT_CONFIGURED',
      error: 'OAuth credentials missing',
    });

    // 2. AccessNotProvisionedError -> 403 ACCESS_NOT_PROVISIONED
    const r2 = createMockRes();
    prodHandler.handle(
      new AccessNotProvisionedError('stranger@example.com'),
      req,
      r2.res,
      next,
    );
    expect(r2.status).toHaveBeenCalledWith(403);
    expect(r2.json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'ACCESS_NOT_PROVISIONED',
        email: 'stranger@example.com',
      }),
    );

    // 3. ZodError -> 400 VALIDATION_ERROR with Zod 4 flattened fieldErrors
    const r3 = createMockRes();
    const badParse = z.object({ email: z.email() }).safeParse({ email: 'not-an-email' });
    if (!badParse.success) {
      prodHandler.handle(badParse.error, req, r3.res, next);
    }
    expect(r3.status).toHaveBeenCalledWith(400);
    expect(r3.json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'VALIDATION_ERROR',
        fieldErrors: expect.objectContaining({
          email: expect.any(Array),
        }),
      }),
    );

    // 4. Unexpected Error -> masks internal message in production
    const r4 = createMockRes();
    prodHandler.handle(new Error('sensitive pg stack detail'), req, r4.res, next);
    expect(r4.status).toHaveBeenCalledWith(500);
    expect(r4.json).toHaveBeenCalledWith({
      code: 'INTERNAL_SERVER_ERROR',
      error: 'Unexpected server error',
    });
  });

  it('validates request payloads via validateRequest middleware', async () => {
    const middleware = validateRequest({
      body: z.object({ email: z.email() }),
    });

    const badNext = vi.fn();
    await middleware(
      { body: { email: 'bad' } } as Request,
      {} as Response,
      badNext as unknown as NextFunction,
    );
    expect(badNext).toHaveBeenCalledWith(expect.any(ApiError));

    const goodNext = vi.fn();
    await middleware(
      { body: { email: 'ops@sonrisa.dev' } } as Request,
      {} as Response,
      goodNext as unknown as NextFunction,
    );
    expect(goodNext).toHaveBeenCalledWith();
  });
});
