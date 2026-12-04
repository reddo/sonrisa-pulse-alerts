import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SpinnerProps extends React.SVGAttributes<SVGSVGElement> {
  'data-icon'?: 'inline-start' | 'inline-end';
}

export function Spinner({ className, ...props }: SpinnerProps) {
  return <Loader2 aria-hidden="true" className={cn('animate-spin', className)} {...props} />;
}
