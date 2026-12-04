import { OAuth2Client } from 'google-auth-library';
import { ENV_KEYS, type RuntimeEnv } from '@sonrisa/shared';
import type { VerifiedGoogleIdentity } from '../context.ts';

export function buildGoogleAuthorizeUrl(
  runtimeEnv: RuntimeEnv,
  redirectUri: string,
  state: string,
): string {
  const oauthClient = new OAuth2Client(
    runtimeEnv.getString(ENV_KEYS.GOOGLE_CLIENT_ID)!,
    runtimeEnv.getString(ENV_KEYS.GOOGLE_CLIENT_SECRET)!,
    redirectUri,
  );

  return oauthClient.generateAuthUrl({
    access_type: 'online',
    scope: ['openid', 'email', 'profile'],
    prompt: 'select_account',
    state,
  });
}

export async function verifyGoogleCodeWithLibrary(
  runtimeEnv: RuntimeEnv,
  code: string,
  redirectUri: string,
): Promise<VerifiedGoogleIdentity> {
  const clientId = runtimeEnv.getString(ENV_KEYS.GOOGLE_CLIENT_ID);
  const clientSecret = runtimeEnv.getString(ENV_KEYS.GOOGLE_CLIENT_SECRET);
  if (!clientId || !clientSecret) {
    throw new Error('Google OAuth client credentials are not configured');
  }

  const oauthClient = new OAuth2Client(clientId, clientSecret, redirectUri);
  const { tokens } = await oauthClient.getToken(code);
  if (!tokens.id_token) {
    throw new Error('Google OAuth token response did not include an id_token');
  }

  const ticket = await oauthClient.verifyIdToken({
    idToken: tokens.id_token,
    audience: clientId,
  });
  const payload = ticket.getPayload();
  if (!payload || !payload.email || !payload.sub) {
    throw new Error('Invalid Google ID token payload');
  }

  return {
    email: payload.email,
    emailVerified: Boolean(payload.email_verified),
    googleSub: payload.sub,
    name: payload.name ?? null,
    avatarUrl: payload.picture ?? null,
  };
}
