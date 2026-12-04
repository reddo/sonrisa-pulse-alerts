import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/helpers/cn';

export interface PageLoadingSkeletonProps {
  sections?: number;
  label?: string;
  className?: string;
}

/**
 * Accessible route/section loading placeholder composing shadcn `Skeleton` and `Card`.
 */
export function PageLoadingSkeleton({
  sections = 2,
  label = 'Loading page content',
  className,
}: PageLoadingSkeletonProps) {
  const count = Math.max(1, sections);

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={cn('flex flex-col gap-6', className)}
    >
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>

      {Array.from({ length: count }).map((_, idx) => (
        <Card key={idx}>
          <CardHeader>
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
