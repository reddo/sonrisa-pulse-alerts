import type { SourceHealthStatus } from '@sonrisa/shared';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { formatIdentifierLabel } from '@/helpers/format-label';
import { cn } from '@/helpers/cn';

export interface SourceComplianceBadgesProps {
  healthStatus: SourceHealthStatus;
  delayMinutes: number;
  redistributionAllowed: boolean;
  attributionRequired: boolean;
  className?: string;
}

const HEALTH_VARIANT_MAP: Record<SourceHealthStatus, NonNullable<BadgeProps['variant']>> = {
  healthy: 'secondary',
  degraded: 'outline',
  quarantined: 'destructive',
};

/**
 * Displays source operational health and v1 licensing guardrails (`delay_minutes > 0`,
 * `redistribution_allowed = false`, `attribution_required = true`) using semantic Badge variants.
 */
export function SourceComplianceBadges({
  healthStatus,
  delayMinutes,
  redistributionAllowed,
  attributionRequired,
  className,
}: SourceComplianceBadgesProps) {
  return (
    <div className={cn('flex flex-wrap items-center gap-1.5', className)}>
      <Badge variant={HEALTH_VARIANT_MAP[healthStatus]}>
        {formatIdentifierLabel(healthStatus)}
      </Badge>

      {delayMinutes > 0 ? (
        <Badge variant="outline">Delayed {delayMinutes}m</Badge>
      ) : null}

      {!redistributionAllowed ? (
        <Badge variant="destructive">No Redistribution</Badge>
      ) : null}

      {attributionRequired ? (
        <Badge variant="outline">Attribution Required</Badge>
      ) : null}
    </div>
  );
}
