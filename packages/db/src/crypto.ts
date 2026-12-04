import crypto from 'node:crypto';

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function generateSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = `spa_sess_${crypto.randomBytes(32).toString('base64url')}`;
  return {
    rawToken,
    tokenHash: sha256Hex(rawToken),
  };
}

export function generateServiceApiKey(channelHint?: string): {
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
} {
  const sanitizedHint = channelHint
    ? channelHint.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12)
    : 'gen';
  const secretPart = crypto.randomBytes(24).toString('base64url');
  const rawKey = `spa_svc_${sanitizedHint}_${secretPart}`;
  return {
    rawKey,
    keyPrefix: rawKey.slice(0, 18),
    keyHash: sha256Hex(rawKey),
  };
}

export function generateClickToken(): string {
  return crypto.randomBytes(18).toString('base64url');
}
