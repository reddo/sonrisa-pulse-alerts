import * as React from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

const FieldGroup = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn('flex flex-col gap-4', className)} {...props} />
  ),
);
FieldGroup.displayName = 'FieldGroup';

export interface FieldProps extends React.HTMLAttributes<HTMLDivElement> {
  orientation?: 'vertical' | 'horizontal';
}

const Field = React.forwardRef<HTMLDivElement, FieldProps>(
  ({ className, orientation = 'vertical', ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'group/field',
        orientation === 'horizontal'
          ? 'flex items-center justify-between gap-3'
          : 'flex flex-col gap-1.5',
        'data-[disabled]:opacity-60',
        className,
      )}
      {...props}
    />
  ),
);
Field.displayName = 'Field';

const FieldLabel = React.forwardRef<
  React.ElementRef<typeof Label>,
  React.ComponentPropsWithoutRef<typeof Label>
>(({ className, ...props }, ref) => (
  <Label
    ref={ref}
    className={cn('group-data-[invalid]/field:text-destructive', className)}
    {...props}
  />
));
FieldLabel.displayName = 'FieldLabel';

const FieldDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn(
      'text-xs text-muted-foreground group-data-[invalid]/field:text-destructive',
      className,
    )}
    {...props}
  />
));
FieldDescription.displayName = 'FieldDescription';

const FieldSet = React.forwardRef<HTMLFieldSetElement, React.FieldsetHTMLAttributes<HTMLFieldSetElement>>(
  ({ className, ...props }, ref) => (
    <fieldset ref={ref} className={cn('flex flex-col gap-3', className)} {...props} />
  ),
);
FieldSet.displayName = 'FieldSet';

const FieldLegend = React.forwardRef<
  HTMLLegendElement,
  React.HTMLAttributes<HTMLLegendElement> & { variant?: 'legend' | 'label' }
>(({ className, variant = 'legend', ...props }, ref) => (
  <legend
    ref={ref}
    className={cn(
      variant === 'label' ? 'text-sm font-medium leading-none' : 'text-base font-semibold',
      className,
    )}
    {...props}
  />
));
FieldLegend.displayName = 'FieldLegend';

export { FieldGroup, Field, FieldLabel, FieldDescription, FieldSet, FieldLegend };
