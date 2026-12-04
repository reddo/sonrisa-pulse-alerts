import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  CreateAlertRuleInputSchema,
  EventCategorySchema,
  ThresholdOperatorSchema,
  type ChannelDestination,
  type EventCategory,
  type ThresholdOperator,
} from '@sonrisa/shared';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { formatIdentifierLabel } from '@/helpers/format-label';
import { queryKeys } from '@/lib/queries/query-keys';
import { rulesMutations, type HydratedAlertRule } from '@/lib/queries/rules.queries';

export interface RuleFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  destinations: ChannelDestination[];
  editingRule: HydratedAlertRule | null;
}

const ANY_CATEGORY = 'any';

export function RuleFormDialog({
  open,
  onOpenChange,
  destinations,
  editingRule,
}: RuleFormDialogProps) {
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(ANY_CATEGORY);
  const [keywordOrTopic, setKeywordOrTopic] = useState('');
  const [entity, setEntity] = useState('');
  const [region, setRegion] = useState('');
  const [useThreshold, setUseThreshold] = useState(false);
  const [thresholdMetric, setThresholdMetric] = useState('magnitude');
  const [thresholdOp, setThresholdOp] = useState<ThresholdOperator>('gte');
  const [thresholdVal, setThresholdVal] = useState('5.5');
  const [latencyOverride, setLatencyOverride] = useState('');
  const [selectedDestIds, setSelectedDestIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingRule) {
      setName(editingRule.name);
      setCategory(editingRule.category ?? ANY_CATEGORY);
      setKeywordOrTopic(editingRule.keywordOrTopic ?? '');
      setEntity(editingRule.entity ?? '');
      setRegion(editingRule.region ?? '');
      if (editingRule.threshold) {
        setUseThreshold(true);
        setThresholdMetric(editingRule.threshold.metric);
        setThresholdOp(editingRule.threshold.operator);
        setThresholdVal(String(editingRule.threshold.value));
      } else {
        setUseThreshold(false);
        setThresholdMetric('magnitude');
        setThresholdOp('gte');
        setThresholdVal('5.5');
      }
      setLatencyOverride(
        editingRule.latencyOverrideSeconds !== null
          ? String(editingRule.latencyOverrideSeconds)
          : '',
      );
      setSelectedDestIds(editingRule.destinationIds);
    } else {
      setName('');
      setCategory(ANY_CATEGORY);
      setKeywordOrTopic('');
      setEntity('');
      setRegion('');
      setUseThreshold(false);
      setThresholdMetric('magnitude');
      setThresholdOp('gte');
      setThresholdVal('5.5');
      setLatencyOverride('');
      setSelectedDestIds(destinations.slice(0, 1).map((d) => d.id));
    }
    setFormError(null);
  }, [open, editingRule, destinations]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const rawInput = {
        name: name.trim(),
        enabled: editingRule ? editingRule.enabled : true,
        category: category === ANY_CATEGORY ? null : (category as EventCategory),
        keywordOrTopic: keywordOrTopic.trim() || null,
        entity: entity.trim() || null,
        region: region.trim() || null,
        threshold: useThreshold
          ? {
              metric: thresholdMetric.trim(),
              operator: thresholdOp,
              value: Number(thresholdVal),
            }
          : null,
        cadence: 'realtime' as const,
        latencyOverrideSeconds:
          latencyOverride.trim() !== '' ? Number(latencyOverride.trim()) : null,
        destinationIds: selectedDestIds,
      };

      const parsed = CreateAlertRuleInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0]?.message ?? 'Invalid alert rule configuration.';
        throw new Error(firstIssue);
      }

      if (editingRule) {
        return rulesMutations.update(editingRule.id, parsed.data);
      }
      return rulesMutations.create(parsed.data);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.rules.all() });
      toast.success(editingRule ? 'Alert rule updated' : 'Alert rule created');
      onOpenChange(false);
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Unable to save rule';
      setFormError(msg);
      toast.error(msg);
    },
  });

  function toggleDestination(destId: string, checked: boolean) {
    setSelectedDestIds((prev) =>
      checked ? Array.from(new Set([...prev, destId])) : prev.filter((id) => id !== destId),
    );
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    saveMutation.mutate();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editingRule ? 'Edit Alert Rule' : 'Create Alert Rule'}</DialogTitle>
          <DialogDescription>
            Flat matching: every specified filter must match a confirmed event group. Events missing
            a required region or numeric metric do not match.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <FieldGroup>
            <Field data-invalid={formError && !name.trim() ? true : undefined}>
              <FieldLabel htmlFor="rule-name">Rule Name</FieldLabel>
              <Input
                id="rule-name"
                placeholder="Pacific Rim Major Earthquakes"
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={formError && !name.trim() ? true : undefined}
                required
              />
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="rule-category">Event Category</FieldLabel>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger id="rule-category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value={ANY_CATEGORY}>Any Category</SelectItem>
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
                <FieldLabel htmlFor="rule-latency">Latency Override (seconds)</FieldLabel>
                <Input
                  id="rule-latency"
                  type="number"
                  min={0}
                  max={86400}
                  placeholder="Use severity default"
                  value={latencyOverride}
                  onChange={(e) => setLatencyOverride(e.target.value)}
                />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="rule-keyword">Keyword / Topic</FieldLabel>
                <Input
                  id="rule-keyword"
                  placeholder="earthquake / rate"
                  value={keywordOrTopic}
                  onChange={(e) => setKeywordOrTopic(e.target.value)}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="rule-entity">Entity / Ticker</FieldLabel>
                <Input
                  id="rule-entity"
                  placeholder="BTC / AAPL"
                  value={entity}
                  onChange={(e) => setEntity(e.target.value)}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="rule-region">Region / Location</FieldLabel>
                <Input
                  id="rule-region"
                  placeholder="California"
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                />
              </Field>
            </div>

            <Field orientation="horizontal">
              <div className="flex flex-col gap-0.5">
                <FieldLabel htmlFor="rule-use-threshold">Numeric / Percentage Threshold</FieldLabel>
                <FieldDescription>
                  Require a metric such as seismic magnitude or % move.
                </FieldDescription>
              </div>
              <Switch
                id="rule-use-threshold"
                checked={useThreshold}
                onCheckedChange={setUseThreshold}
              />
            </Field>

            {useThreshold ? (
              <div className="grid gap-3 sm:grid-cols-3">
                <Field>
                  <FieldLabel htmlFor="rule-th-metric">Metric Key</FieldLabel>
                  <Input
                    id="rule-th-metric"
                    placeholder="magnitude / pctChange"
                    value={thresholdMetric}
                    onChange={(e) => setThresholdMetric(e.target.value)}
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="rule-th-op">Operator</FieldLabel>
                  <Select
                    value={thresholdOp}
                    onValueChange={(v) => setThresholdOp(v as ThresholdOperator)}
                  >
                    <SelectTrigger id="rule-th-op">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {ThresholdOperatorSchema.options.map((op) => (
                          <SelectItem key={op} value={op}>
                            {op === 'gte'
                              ? '≥ (gte)'
                              : op === 'lte'
                                ? '≤ (lte)'
                                : op === 'abs_gte'
                                  ? '|x| ≥ (abs_gte)'
                                  : '= (eq)'}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel htmlFor="rule-th-val">Value</FieldLabel>
                  <Input
                    id="rule-th-val"
                    type="number"
                    step="any"
                    value={thresholdVal}
                    onChange={(e) => setThresholdVal(e.target.value)}
                  />
                </Field>
              </div>
            ) : null}

            <FieldSet>
              <FieldLegend variant="label">Notification Destinations</FieldLegend>
              <FieldDescription>
                Select at least one opted-in workspace destination.
              </FieldDescription>
              {destinations.length === 0 ? (
                <p className="text-xs text-destructive">
                  No workspace destinations configured yet. Ask a Workspace Admin to add an Email or
                  Slack destination in the Admin Console.
                </p>
              ) : (
                <FieldGroup className="gap-2">
                  {destinations.map((dest) => (
                    <Field key={dest.id} orientation="horizontal">
                      <FieldLabel htmlFor={`dest-${dest.id}`} className="font-normal">
                        {dest.label}{' '}
                        <span className="text-xs text-muted-foreground">
                          ({formatIdentifierLabel(dest.channelType)})
                        </span>
                      </FieldLabel>
                      <Switch
                        id={`dest-${dest.id}`}
                        checked={selectedDestIds.includes(dest.id)}
                        onCheckedChange={(checked) => toggleDestination(dest.id, checked)}
                      />
                    </Field>
                  ))}
                </FieldGroup>
              )}
            </FieldSet>

            {formError ? (
              <p role="alert" className="text-xs text-destructive">
                {formError}
              </p>
            ) : null}
          </FieldGroup>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saveMutation.isPending || destinations.length === 0}
            >
              {saveMutation.isPending ? <Spinner data-icon="inline-start" /> : null}
              {editingRule ? 'Save Changes' : 'Create Rule'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
