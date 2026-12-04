import { Activity } from 'lucide-react';
import { EventCategorySchema, SeveritySchema } from '@sonrisa/shared';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function App() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl items-center justify-center p-6">
      <Card className="w-full">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-primary" />
            <CardTitle>Sonrisa Pulse Alerts</CardTitle>
          </div>
          <CardDescription>
            Step 1 scaffold ready — shared contracts, Tailwind CSS, and shadcn/ui wired up. Full Dashboard arrives in Step 3.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              v1 Categories (@sonrisa/shared)
            </p>
            <div className="flex flex-wrap gap-2">
              {EventCategorySchema.options.map((cat) => (
                <Badge key={cat} variant="secondary">
                  {cat}
                </Badge>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Severity Tiers
            </p>
            <div className="flex flex-wrap gap-2">
              {SeveritySchema.options.map((sev) => (
                <Badge key={sev} variant="outline">
                  {sev}
                </Badge>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
