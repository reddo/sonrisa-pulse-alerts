import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/helpers/cn';

export interface PageLayoutProps {
  title: string;
  description?: string;
  badge?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Canonical page container used by every route screen in `@sonrisa/web`.
 * Enforces consistent page heading hierarchy, action toolbar placement,
 * separator divider, and `flex flex-col gap-6` vertical rhythm.
 */
export function PageLayout({
  title,
  description,
  badge,
  actions,
  children,
  className,
}: PageLayoutProps) {
  return (
    <div className={cn('flex flex-col gap-6', className)}>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {badge ? <Badge variant="outline">{badge}</Badge> : null}
          </div>
          {description ? (
            <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>
          ) : null}
        </div>

        {actions ? (
          <div className="flex shrink-0 items-center gap-2">{actions}</div>
        ) : null}
      </div>

      <Separator />

      <div className="flex flex-col gap-6">{children}</div>
    </div>
  );
}
