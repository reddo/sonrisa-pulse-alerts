import crypto from 'node:crypto';
import { Router } from 'express';
import type { AppDependencies } from '../context.js';
import { API_ERROR_CODES, ApiError } from '../errors/api-error.js';
import { asyncHandler, requireDb } from '../http/route-helpers.js';
import {
  buildGoogleAuthorizeUrl,
  verifyGoogleCodeWithLibrary,
} from './google-oauth.service.js';
import {
  AccessNotProvisionedError,
  provisionSessionForVerifiedIdentity,
} from './session.service.js';

export function createGoogleOAuthRouter(deps: AppDependencies): Router {
  const router = Router();

  // Start Google OAuth 2.0 Authorization Code flow
  router.get(
    '/google',
    asyncHandler((_req, res) => {
      if (!deps.runtimeEnv.isGoogleOAuthConfigured()) {
        throw ApiError.serviceUnavailable(
          API_ERROR_CODES.GOOGLE_OAUTH_NOT_CONFIGURED,
          'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not set in .env. Configure Google Cloud OAuth credentials or enable AUTH_DEV_BYPASS=true in local development.',
        );
      }

      const state = crypto.randomBytes(24).toString('base64url');
      deps.cookies.setOAuthState(res, state);

      const authorizeUrl = buildGoogleAuthorizeUrl(
        deps.runtimeEnv,
        deps.runtimeConfig.googleRedirectUri,
        state,
      );
      res.redirect(302, authorizeUrl);
    }),
  );

  // Complete Google OAuth 2.0 callback & verify pre-provisioned workspace_members
  router.get(
    '/google/callback',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);

      const code = typeof req.query.code === 'string' ? req.query.code : undefined;
      const state = typeof req.query.state === 'string' ? req.query.state : undefined;
      const expectedState = deps.cookies.extractOAuthState(req);
      deps.cookies.clearOAuthState(res);

      if (!code || !state || !expectedState || state !== expectedState) {
        throw ApiError.badRequest(
          API_ERROR_CODES.INVALID_OAUTH_STATE,
          'Missing or mismatched OAuth state/code.',
        );
      }

      const verifyFn =
        deps.verifyGoogleAuthorizationCode ??
        ((c: string, uri: string) => verifyGoogleCodeWithLibrary(deps.runtimeEnv, c, uri));

      const identity = await verifyFn(code, deps.runtimeConfig.googleRedirectUri);
      if (!identity.emailVerified) {
        throw ApiError.forbidden(
          API_ERROR_CODES.EMAIL_NOT_VERIFIED,
          'Google account email must be verified.',
        );
      }

      const webBase = deps.runtimeConfig.webOrigins[0] ?? 'http://localhost:5173';
      const wantsJson = req.accepts(['html', 'json']) === 'json';

      try {
        const provisioned = await provisionSessionForVerifiedIdentity(
          db,
          {
            email: identity.email,
            googleSub: identity.googleSub,
            name: identity.name,
            avatarUrl: identity.avatarUrl,
          },
          deps.runtimeEnv,
        );

        deps.cookies.setSession(res, provisioned.rawSessionToken, provisioned.expiresAt);
        if (wantsJson) {
          res.json({ session: provisioned.session });
        } else {
          res.redirect(302, `${webBase}/`);
        }
      } catch (err) {
        // Browser HTML navigations redirect to `/access-denied`; JSON requests delegate directly to ApiErrorHandler
        if (err instanceof AccessNotProvisionedError && !wantsJson) {
          res.redirect(302, `${webBase}/access-denied?email=${encodeURIComponent(err.email)}`);
          return;
        }
        throw err;
      }
    }),
  );

  return router;
}
