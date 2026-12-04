import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  CreateSourceInputSchema,
  EventCategorySchema,
  SeveritySchema,
  SourceAdapterTypeSchema,
  type EventCategory,
  type Severity,
  type SourceAdapterType,
} from '@sonrisa/shared';
import { SourceComplianceBadges } from '@/components/domain/SourceComplianceBadges';
import { EmptyState } from '@/components/feedback/EmptyState';
import { PageLoadingSkeleton } from '@/components/feedback/PageLoadingSkeleton';
import { PageSection } from '@/components/layout/PageSection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatIdentifierLabel } from '@/helpers/format-label';
import {
  adminMutations,
  adminQueries,
  type AdminSourceItem,
} from '@/lib/queries/admin.queries';
import { queryKeys } from '@/lib/queries/query-keys';

export interface SourcesAdminTabProps {
  isOpsAdmin: boolean;
}

export function SourcesAdminTab({ isOpsAdmin }: SourcesAdminTabProps) {
  const queryClient = useQueryClient();
  const sourcesQuery = useQuery(adminQueries.sources());

  const [editSource, setEditSource] = useState<AdminSourceItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Edit source state (`ops_admin`)
  const [editWeight, setEditWeight] = useState('5');
  const [editSeverity, setEditSeverity] = useState<Severity>('standard');
  const [editEnabled, setEditEnabled] = useState(true);
  const [editLicenseType, setEditLicenseType] = useState('');
  const [editAttrRequired, setEditAttrRequired] = useState(true);
  const [editAttrText, setEditAttrText] = useState('');
  const [editDelayMinutes, setEditDelayMinutes] = useState('0');
  const [editRedistAllowed, setEditRedistAllowed] = useState(true);

  // Create source state (`ops_admin`)
  const [newSlug, setNewSlug] = useState('');
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<EventCategory>('breaking_news');
  const [newAdapter, setNewAdapter] = useState<SourceAdapterType>('rss_atom');
  const [newUrl, setNewUrl] = useState('');
  const [newWeight, setNewWeight] = useState('5');
  const [newLicense, setNewLicense] = useState('Publisher RSS (Attribution Required)');
  const [newAttrText, setNewAttrText] = useState('');

  const wsToggleMutation = useMutation({
    mutationFn: ({ sourceId, enabled }: { sourceId: string; enabled: boolean }) =>
      adminMutations.setWorkspaceSourceEnabled(sourceId, enabled),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.admin.sources() });
      toast.success('Workspace source preference updated');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Unable to update workspace source');
    },
  });

  const updateGlobalMutation = useMutation({
    mutationFn: () => {
      if (!editSource) throw new Error('No source selected');
      return adminMutations.updateSource(editSource.id, {
        weight: Number(editWeight),
        defaultSeverity: editSeverity,
        enabled: editEnabled,
        licenseType: editLicenseType.trim(),
        attributionRequired: editAttrRequired,
        attributionText: editAttrText.trim() || null,
        delayMinutes: Number(editDelayMinutes) || 0,
        redistributionAllowed: editRedistAllowed,
      });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.sources() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.auditLogs() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.stats() }),
      ]);
      toast.success('Global source & licensing updated (audit log recorded)');
      setEditSource(null);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Unable to update global source');
    },
  });

  const createGlobalMutation = useMutation({
    mutationFn: () => {
      const parsed = CreateSourceInputSchema.safeParse({
        slug: newSlug.trim(),
        name: newName.trim(),
        category: newCategory,
        adapterType: newAdapter,
        endpointUrl: newUrl.trim(),
        pollIntervalSeconds: 120,
        enabled: true,
        weight: Number(newWeight),
        defaultSeverity: 'standard',
        licenseType: newLicense.trim(),
        attributionRequired: true,
        attributionText: newAttrText.trim() || null,
        delayMinutes: 0,
        redistributionAllowed: true,
        termsUrl: null,
        adapterConfig: {},
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? 'Invalid source fields');
      }
      return adminMutations.createSource(parsed.data);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.sources() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.auditLogs() }),
      ]);
      toast.success('Global source added');
      setCreateOpen(false);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Unable to create source');
    },
  });

  function openEditModal(src: AdminSourceItem) {
    setEditSource(src);
    setEditWeight(String(src.weight));
    setEditSeverity(src.defaultSeverity);
    setEditEnabled(src.enabled);
    setEditLicenseType(src.licenseType);
    setEditAttrRequired(src.attributionRequired);
    setEditAttrText(src.attributionText ?? '');
    setEditDelayMinutes(String(src.delayMinutes));
    setEditRedistAllowed(src.redistributionAllowed);
  }

  function handleEditSubmit(event: FormEvent) {
    event.preventDefault();
    updateGlobalMutation.mutate();
  }

  function handleCreateSubmit(event: FormEvent) {
    event.preventDefault();
    createGlobalMutation.mutate();
  }

  return (
    <PageSection
      title="Data Sources & Licensing Guardrails"
      description={
        isOpsAdmin
          ? 'Ops Admin: Manage global sources, confirmation weights (1–10), default severities, and licensing metadata (every mutation writes to admin_audit_logs).'
          : 'Workspace Admin: Enable or disable ops-approved sources for your workspace via workspace_source_configs.'
      }
      actions={
        isOpsAdmin ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus data-icon="inline-start" />
            Add Global Source
          </Button>
        ) : null
      }
    >
      {sourcesQuery.isLoading ? (
        <PageLoadingSkeleton sections={1} label="Loading data sources" />
      ) : (sourcesQuery.data?.sources.length ?? 0) === 0 ? (
        <EmptyState
          icon={Database}
          title="No data sources seeded"
          description="Run pnpm db:seed to populate the default free feed catalog."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Workspace Active</TableHead>
              <TableHead>Source & License</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Weight & Default Tier</TableHead>
              <TableHead>Health & Compliance Guardrails</TableHead>
              {isOpsAdmin ? <TableHead className="text-right">Ops Tuning</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sourcesQuery.data!.sources.map((src) => (
              <TableRow key={src.id}>
                <TableCell>
                  <Switch
                    aria-label={`Workspace enable ${src.name}`}
                    checked={src.enabled && src.workspaceEnabled}
                    disabled={!src.enabled || wsToggleMutation.isPending}
                    onCheckedChange={(checked) =>
                      wsToggleMutation.mutate({ sourceId: src.id, enabled: checked })
                    }
                  />
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{src.name}</span>
                      {!src.enabled ? <Badge variant="outline">Global Disabled</Badge> : null}
                    </div>
                    <span className="text-xs text-muted-foreground">{src.licenseType}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">{formatIdentifierLabel(src.category)}</Badge>
                </TableCell>
                <TableCell className="text-xs">
                  <span className="font-semibold">w={src.weight}</span> ·{' '}
                  {formatIdentifierLabel(src.defaultSeverity)}
                </TableCell>
                <TableCell>
                  <SourceComplianceBadges
                    healthStatus={src.healthStatus}
                    delayMinutes={src.delayMinutes}
                    redistributionAllowed={src.redistributionAllowed}
                    attributionRequired={src.attributionRequired}
                  />
                </TableCell>
                {isOpsAdmin ? (
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Tune ${src.name}`}
                      onClick={() => openEditModal(src)}
                    >
                      <Pencil />
                    </Button>
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {/* Ops Admin: Tune Source & Licensing Dialog */}
      <Dialog open={Boolean(editSource)} onOpenChange={(o) => !o && setEditSource(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tune Global Source & Licensing</DialogTitle>
            <DialogDescription>
              {editSource?.name} — changes are recorded in <code>admin_audit_logs</code>.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleEditSubmit} className="flex flex-col gap-4">
            <FieldGroup>
              <Field orientation="horizontal">
                <FieldLabel htmlFor="src-edit-enabled">Globally Enabled</FieldLabel>
                <Switch
                  id="src-edit-enabled"
                  checked={editEnabled}
                  onCheckedChange={setEditEnabled}
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="src-edit-weight">Confirmation Weight (1–10)</FieldLabel>
                  <Input
                    id="src-edit-weight"
                    type="number"
                    min={1}
                    max={10}
                    value={editWeight}
                    onChange={(e) => setEditWeight(e.target.value)}
                    required
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="src-edit-sev">Default Severity</FieldLabel>
                  <Select
                    value={editSeverity}
                    onValueChange={(v) => setEditSeverity(v as Severity)}
                  >
                    <SelectTrigger id="src-edit-sev">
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

              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="src-edit-license">License Type</FieldLabel>
                  <Input
                    id="src-edit-license"
                    value={editLicenseType}
                    onChange={(e) => setEditLicenseType(e.target.value)}
                    required
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="src-edit-delay">Data Delay (minutes)</FieldLabel>
                  <Input
                    id="src-edit-delay"
                    type="number"
                    min={0}
                    value={editDelayMinutes}
                    onChange={(e) => setEditDelayMinutes(e.target.value)}
                  />
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="src-edit-attr-text">Payload Attribution Text</FieldLabel>
                <Input
                  id="src-edit-attr-text"
                  value={editAttrText}
                  onChange={(e) => setEditAttrText(e.target.value)}
                  placeholder="Source: Agency / Publisher Name"
                />
                <FieldDescription>
                  Automatically appended to Email and Slack payloads when Attribution Required is on.
                </FieldDescription>
              </Field>

              <Field orientation="horizontal">
                <FieldLabel htmlFor="src-edit-attr-req">Attribution Required</FieldLabel>
                <Switch
                  id="src-edit-attr-req"
                  checked={editAttrRequired}
                  onCheckedChange={setEditAttrRequired}
                />
              </Field>

              <Field orientation="horizontal">
                <FieldLabel htmlFor="src-edit-redist">Redistribution Allowed</FieldLabel>
                <Switch
                  id="src-edit-redist"
                  checked={editRedistAllowed}
                  onCheckedChange={setEditRedistAllowed}
                />
              </Field>
            </FieldGroup>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditSource(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateGlobalMutation.isPending}>
                {updateGlobalMutation.isPending ? <Spinner data-icon="inline-start" /> : null}
                Save & Audit
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Ops Admin: Create Global Source Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Global Feed Source</DialogTitle>
            <DialogDescription>
              Register a new public RSS/Atom or JSON feed (never put API secrets in URL or config).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateSubmit} className="flex flex-col gap-4">
            <FieldGroup>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="src-new-slug">Slug</FieldLabel>
                  <Input
                    id="src-new-slug"
                    placeholder="reuters-world-rss"
                    value={newSlug}
                    onChange={(e) => setNewSlug(e.target.value)}
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="src-new-name">Display Name</FieldLabel>
                  <Input
                    id="src-new-name"
                    placeholder="Reuters World RSS"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    required
                  />
                </Field>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <Field>
                  <FieldLabel htmlFor="src-new-cat">Category</FieldLabel>
                  <Select
                    value={newCategory}
                    onValueChange={(v) => setNewCategory(v as EventCategory)}
                  >
                    <SelectTrigger id="src-new-cat">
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
                  <FieldLabel htmlFor="src-new-adapter">Adapter</FieldLabel>
                  <Select
                    value={newAdapter}
                    onValueChange={(v) => setNewAdapter(v as SourceAdapterType)}
                  >
                    <SelectTrigger id="src-new-adapter">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {SourceAdapterTypeSchema.options.map((ad) => (
                          <SelectItem key={ad} value={ad}>
                            {ad}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel htmlFor="src-new-weight">Weight (1–10)</FieldLabel>
                  <Input
                    id="src-new-weight"
                    type="number"
                    min={1}
                    max={10}
                    value={newWeight}
                    onChange={(e) => setNewWeight(e.target.value)}
                  />
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="src-new-url">Endpoint URL</FieldLabel>
                <Input
                  id="src-new-url"
                  type="url"
                  placeholder="https://example.org/rss.xml"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  required
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="src-new-license">License Type</FieldLabel>
                <Input
                  id="src-new-license"
                  value={newLicense}
                  onChange={(e) => setNewLicense(e.target.value)}
                  required
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="src-new-attr">Attribution Text</FieldLabel>
                <Input
                  id="src-new-attr"
                  placeholder="Source: Publisher RSS"
                  value={newAttrText}
                  onChange={(e) => setNewAttrText(e.target.value)}
                />
              </Field>
            </FieldGroup>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createGlobalMutation.isPending}>
                {createGlobalMutation.isPending ? <Spinner data-icon="inline-start" /> : null}
                Create Source
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageSection>
  );
}
