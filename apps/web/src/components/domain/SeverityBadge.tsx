import type { Severity } from '@sonrisa/shared';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { formatIdentifierLabel } from '@/helpers/format-label';

export interface SeverityBadgeProps {
  severity: Severity;
  className?: string;
}

const SEVERITY_VARIANT_MAP: Record<Severity, NonNullable<BadgeProps['variant']>> = {
  critical: 'destructive',
  high: 'default',
  standard: 'secondary',
};

/**
 * Standardized semantic severity pill (`critical` -> `destructive`, `high` -> `default`, `standard` -> `secondary`).
 */
export function SeverityBadge({ severity, className }: SeverityBadgeProps) {
  return (
    <Badge variant={SEVERITY_VARIANT_MAP[severity]} className={className}>
      {formatIdentifierLabel(severity)}
    </Badge>
  );
}
