import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import { toast } from 'sonner';
import {
  EventCategorySchema,
  SeveritySchema,
  type EventCategory,
  type Severity,
} from '@sonrisa/shared';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { formatIdentifierLabel } from '@/helpers/format-label';
import { adminMutations, adminQueries } from '@/lib/queries/admin.queries';
import { queryKeys } from '@/lib/queries/query-keys';

export interface EventSimulatorSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EventSimulatorSheet({ open, onOpenChange }: EventSimulatorSheetProps) {
  const queryClient = useQueryClient();
  const { data: sourcesData } = useQuery({
    ...adminQueries.sources(),
    enabled: open,
  });

  const [sourceId, setSourceId] = useState('');
  const [title, setTitle] = useState('M 6.1 Earthquake offshore Northern California');
  const [summary, setSummary] = useState('Preliminary seismic event detected for confirmation testing.');
  const [category, setCategory] = useState<EventCategory>('natural_disaster');
  const [severity, setSeverity] = useState<Severity>('high');
  const [topic, setTopic] = useState('earthquake');
  const [entity, setEntity] = useState('earthquake');
  const [region, setRegion] = useState('California');
  const [metricName, setMetricName] = useState('magnitude');
  const [metricValue, setMetricValue] = useState('6.1');
  const [fingerprintOverride, setFingerprintOverride] = useState('demo-cluster-1');
  const [sourceUrl, setSourceUrl] = useState('https://earthquake.usgs.gov/earthquakes/eventpage/demo1');

  const activeSourceId = sourceId || sourcesData?.sources[0]?.id || '';

  const injectMutation = useMutation({
    mutationFn: () => {
      const parsedNum = Number(metricValue);
      const metrics: Record<string, number> =
        metricName.trim() && Number.isFinite(parsedNum)
          ? { [metricName.trim()]: parsedNum }
          : {};

      return adminMutations.injectTestEvent({
        sourceId: activeSourceId,
        sourceUrl: sourceUrl.trim() || 'https://example.org/events/synthetic',
        title: title.trim(),
        summary: summary.trim() || undefined,
        category,
        severity,
        topics: topic.trim() ? [topic.trim()] : [],
        entities: entity.trim() ? [entity.trim()] : [],
        metrics,
        region: region.trim() || null,
        fingerprintOverride: fingerprintOverride.trim() || undefined,
      });
    },
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.events.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.rules.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.all() }),
      ]);
      toast.success(
        `Event ingested → ${formatIdentifierLabel(res.dedupGroup.confirmationState)} (weight ${res.dedupGroup.combinedWeight}, ${res.dispatchesCreated.length} dispatch(es) queued)`,
      );
      onOpenChange(false);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to inject synthetic event');
    },
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!activeSourceId || !title.trim()) {
      toast.error('Select a source and enter a headline.');
      return;
    }
    injectMutation.mutate();
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Simulate Canonical Event</SheetTitle>
          <SheetDescription>
            Inject a synthetic event from any configured source. Reuse the same Fingerprint Key
            across two different sources to watch multi-source confirmation trigger queued dispatches.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="sim-source">Originating Source</FieldLabel>
              <Select value={activeSourceId} onValueChange={setSourceId}>
                <SelectTrigger id="sim-source">
                  <SelectValue placeholder="Choose source" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {(sourcesData?.sources ?? []).map((src) => (
                      <SelectItem key={src.id} value={src.id}>
                        {src.name} (w={src.weight})
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <FieldDescription>
                Each distinct source contributes its configured weight once per cluster.
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="sim-title">Event Headline</FieldLabel>
              <Input
                id="sim-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="sim-summary">Summary</FieldLabel>
              <Textarea
                id="sim-summary"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
              />
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="sim-category">Category</FieldLabel>
                <Select
                  value={category}
                  onValueChange={(v) => setCategory(v as EventCategory)}
                >
                  <SelectTrigger id="sim-category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {EventCategorySchema.options.map((cat) => (
                        <SelectItem key={cat} value={cat}>
                          {formatIdentifierLabel(cat)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel htmlFor="sim-severity">Severity Tier</FieldLabel>
                <Select value={severity} onValueChange={(v) => setSeverity(v as Severity)}>
                  <SelectTrigger id="sim-severity">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {SeveritySchema.options.map((sev) => (
                        <SelectItem key={sev} value={sev}>
                          {formatIdentifierLabel(sev)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="sim-topic">Topic</FieldLabel>
                <Input
                  id="sim-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="earthquake"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="sim-entity">Entity / Ticker</FieldLabel>
                <Input
                  id="sim-entity"
                  value={entity}
                  onChange={(e) => setEntity(e.target.value)}
                  placeholder="AAPL / BTC"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="sim-region">Region</FieldLabel>
                <Input
                  id="sim-region"
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  placeholder="California"
                />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="sim-metric-key">Metric Name</FieldLabel>
                <Input
                  id="sim-metric-key"
                  value={metricName}
                  onChange={(e) => setMetricName(e.target.value)}
                  placeholder="magnitude / pctChange"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="sim-metric-val">Metric Value</FieldLabel>
                <Input
                  id="sim-metric-val"
                  type="number"
                  step="any"
                  value={metricValue}
                  onChange={(e) => setMetricValue(e.target.value)}
                />
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="sim-fp">Deduplication Fingerprint Key</FieldLabel>
              <Input
                id="sim-fp"
                value={fingerprintOverride}
                onChange={(e) => setFingerprintOverride(e.target.value)}
                placeholder="demo-cluster-1"
              />
              <FieldDescription>
                Keep identical across two injections to cluster them into the same dedupGroupId.
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="sim-url">Canonical Source URL</FieldLabel>
              <Input
                id="sim-url"
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
              />
            </Field>
          </FieldGroup>

          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={injectMutation.isPending}>
              {injectMutation.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <FlaskConical data-icon="inline-start" />
              )}
              Inject Event
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
