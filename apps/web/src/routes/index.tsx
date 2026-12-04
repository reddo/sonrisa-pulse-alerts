import { createRoute } from '@tanstack/react-router';
import { EventCategorySchema, SeveritySchema } from '@sonrisa/shared';
import { PageLayout } from '@/components/layout/PageLayout';
import { PageSection } from '@/components/layout/PageSection';
import { Badge } from '@/components/ui/badge';
import { formatIdentifierLabel } from '@/helpers/format-label';
import { rootRoute } from './__root';

export const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: HomeOverviewPage,
});

export function HomeOverviewPage() {
  return (
    <PageLayout
      title="Platform Overview"
      badge="Step 1 Foundation"
      description="Shared Zod 4 contracts, TanStack Router + TanStack Query context, Tailwind CSS, and reusable shadcn/ui layout primitives are wired up. Full Dashboard arrives in Step 3."
    >
      <PageSection
        title="Monitored Event Categories"
        description="Canonical event domains exported from @sonrisa/shared."
      >
        <div className="flex flex-wrap gap-2">
          {EventCategorySchema.options.map((category) => (
            <Badge key={category} variant="secondary">
              {formatIdentifierLabel(category)}
            </Badge>
          ))}
        </div>
      </PageSection>

      <PageSection
        title="Confirmation Severity Tiers"
        description="Three-tier weighted multi-source confirmation policy."
      >
        <div className="flex flex-wrap gap-2">
          {SeveritySchema.options.map((severity) => (
            <Badge key={severity} variant="outline">
              {formatIdentifierLabel(severity)}
            </Badge>
          ))}
        </div>
      </PageSection>
    </PageLayout>
  );
}
