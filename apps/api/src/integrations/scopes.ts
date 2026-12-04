/**
 * Pure scope evaluation helpers for independent integration service tokens (`spa_svc_...`).
 */
export function hasConsumeScopeForChannel(scopes: string[], channelType: string): boolean {
  return (
    scopes.includes('integrations:consume:*') ||
    scopes.includes(`integrations:consume:${channelType}`)
  );
}

export function canReportOutcome(scopes: string[], channelType: string): boolean {
  return scopes.includes('integrations:report') || hasConsumeScopeForChannel(scopes, channelType);
}

