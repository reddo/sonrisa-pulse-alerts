import { AlertCircle, RotateCcw } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { cn } from '@/helpers/cn';

export interface ErrorStateProps {
  title?: string;
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
  className?: string;
}

/**
 * Standardized destructive Alert callout for query or action failures,
 * optionally exposing a retry button wired to TanStack Query's `refetch` / `reset`.
 */
export function ErrorState({
  title = 'Unable to load data',
  message,
  retryLabel = 'Try again',
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <Alert variant="destructive" className={cn('flex flex-col gap-3', className)}>
      <AlertCircle aria-hidden="true" />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <AlertTitle>{title}</AlertTitle>
          <AlertDescription>{message}</AlertDescription>
        </div>
        {onRetry ? (
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <RotateCcw data-icon="inline-start" aria-hidden="true" />
            {retryLabel}
          </Button>
        ) : null}
      </div>
    </Alert>
  );
}
