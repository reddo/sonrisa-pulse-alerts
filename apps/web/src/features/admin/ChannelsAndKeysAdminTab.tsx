import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Inbox, KeyRound, Mail, Plus, RotateCcw, ShieldOff, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { SeverityBadge } from '@/components/domain/SeverityBadge';
import { EmptyState } from '@/components/feedback/EmptyState';
import { PageLoadingSkeleton } from '@/components/feedback/PageLoadingSkeleton';
import { PageSection } from '@/components/layout/PageSection';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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
import { formatUtcTimestamp } from '@/helpers/format-telemetry';
import { adminMutations, adminQueries } from '@/lib/queries/admin.queries';
import { queryKeys } from '@/lib/queries/query-keys';

export interface ChannelsAndKeysAdminTabProps {
  isOpsAdmin: boolean;
  activeWorkspaceId: string;
}

export function ChannelsAndKeysAdminTab({
  isOpsAdmin,
  activeWorkspaceId,
}: ChannelsAndKeysAdminTabProps) {
  const queryClient = useQueryClient();
  const channelsQuery = useQuery(adminQueries.channels());
  const keysQuery = useQuery(adminQueries.serviceKeys());
  const outboxQuery = useQuery(adminQueries.outbox());

  // Channel creation state
  const [channelType, setChannelType] = useState<'email' | 'slack'>('email');
  const [label, setLabel] = useState('');
  const [emailAddress, setEmailAddress] = useState('');
  const [slackWorkspaceId, setSlackWorkspaceId] = useState('T00SONRISA');
  const [slackChannelId, setSlackChannelId] = useState('C00ALERTS');
  const [slackChannelName, setSlackChannelName] = useState('#alerts');

  // Service key creation state
  const [keyName, setKeyName] = useState('');
  const [keyScopePreset, setKeyScopePreset] = useState<string>('email');
  const [keyGlobalScope, setKeyGlobalScope] = useState(false);
  const [newlyMintedRawKey, setNewlyMintedRawKey] = useState<string | null>(null);

  const createChannelMutation = useMutation({
    mutationFn: () => {
      const config =
        channelType === 'email'
          ? { emailAddress: emailAddress.trim() }
          : {
              slackWorkspaceId: slackWorkspaceId.trim(),
              slackChannelId: slackChannelId.trim(),
              slackChannelName: slackChannelName.trim() || undefined,
            };

      return adminMutations.createChannel({
        channelType,
        label: label.trim(),
        enabled: true,
        config,
      });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.channels() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.rules.destinations() }),
      ]);
      setLabel('');
      setEmailAddress('');
      toast.success('Notification destination added');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Unable to add destination');
    },
  });

  const updateChannelMutation = useMutation({
    mutationFn: ({
      channelId,
      enabled,
      clearFailure,
    }: {
      channelId: string;
      enabled?: boolean;
      clearFailure?: boolean;
    }) => adminMutations.updateChannel(channelId, { enabled, clearFailure }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.channels() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.rules.destinations() }),
      ]);
      toast.success('Destination updated');
    },
  });

  const deleteChannelMutation = useMutation({
    mutationFn: (channelId: string) => adminMutations.deleteChannel(channelId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.channels() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.rules.destinations() }),
      ]);
      toast.success('Destination removed');
    },
  });

  const mintKeyMutation = useMutation({
    mutationFn: () => {
      const scopes =
        keyScopePreset === 'all'
          ? ['integrations:consume:*', 'integrations:report']
          : [`integrations:consume:${keyScopePreset}`, 'integrations:report'];

      return adminMutations.createServiceKey({
        name: keyName.trim(),
        scopes,
        workspaceId: isOpsAdmin && keyGlobalScope ? null : activeWorkspaceId,
      });
    },
    onSuccess: async (res) => {
      setNewlyMintedRawKey(res.rawKey);
      setKeyName('');
      await queryClient.invalidateQueries({ queryKey: queryKeys.admin.serviceKeys() });
      toast.success('Scoped service API key generated');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Unable to mint service key');
    },
  });

  const revokeKeyMutation = useMutation({
    mutationFn: (keyId: string) => adminMutations.revokeServiceKey(keyId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.admin.serviceKeys() });
      toast.success('Service key revoked');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Unable to revoke service key');
    },
  });

  function handleAddChannel(event: FormEvent) {
    event.preventDefault();
    if (!label.trim()) return;
    createChannelMutation.mutate();
  }

  function handleMintKey(event: FormEvent) {
    event.preventDefault();
    if (!keyName.trim()) return;
    mintKeyMutation.mutate();
  }

  return (
    <div className="flex flex-col gap-6">
      <PageSection
        title="Workspace Notification Destinations"
        description="Configure Email recipients and Slack channel-based opt-in targets (workspaceId + channelId)."
      >
        <form onSubmit={handleAddChannel} className="rounded-lg border bg-muted/30 p-4">
          <FieldGroup>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="ch-type">Channel Adapter</FieldLabel>
                <Select
                  value={channelType}
                  onValueChange={(v) => setChannelType(v as 'email' | 'slack')}
                >
                  <SelectTrigger id="ch-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="email">Email (Transactional HTML/Text)</SelectItem>
                      <SelectItem value="slack">Slack (Block Kit Channel Opt-In)</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel htmlFor="ch-label">Destination Label</FieldLabel>
                <Input
                  id="ch-label"
                  placeholder={
                    channelType === 'email' ? 'Trading Desk Email' : '#market-alerts'
                  }
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  required
                />
              </Field>

              {channelType === 'email' ? (
                <Field>
                  <FieldLabel htmlFor="ch-email">Recipient Email</FieldLabel>
                  <Input
                    id="ch-email"
                    type="email"
                    placeholder="alerts@yourdomain.com"
                    value={emailAddress}
                    onChange={(e) => setEmailAddress(e.target.value)}
                    required
                  />
                </Field>
              ) : (
                <Field>
                  <FieldLabel htmlFor="ch-slack-ws">Slack Workspace ID</FieldLabel>
                  <Input
                    id="ch-slack-ws"
                    placeholder="T01234567"
                    value={slackWorkspaceId}
                    onChange={(e) => setSlackWorkspaceId(e.target.value)}
                    required
                  />
                </Field>
              )}
            </div>

            {channelType === 'slack' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="ch-slack-cid">Slack Channel ID</FieldLabel>
                  <Input
                    id="ch-slack-cid"
                    placeholder="C01234567"
                    value={slackChannelId}
                    onChange={(e) => setSlackChannelId(e.target.value)}
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="ch-slack-cname">Channel Name (optional)</FieldLabel>
                  <Input
                    id="ch-slack-cname"
                    placeholder="#pulse-alerts"
                    value={slackChannelName}
                    onChange={(e) => setSlackChannelName(e.target.value)}
                  />
                </Field>
              </div>
            ) : null}

            <div>
              <Button type="submit" size="sm" disabled={createChannelMutation.isPending}>
                {createChannelMutation.isPending ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <Plus data-icon="inline-start" />
                )}
                Add Destination
              </Button>
            </div>
          </FieldGroup>
        </form>

        {channelsQuery.isLoading ? (
          <PageLoadingSkeleton sections={1} label="Loading channel destinations" />
        ) : (channelsQuery.data?.channels.length ?? 0) === 0 ? (
          <EmptyState
            icon={Mail}
            title="No channel destinations configured"
            description="Add an Email address or Slack channel opt-in above."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Enabled</TableHead>
                <TableHead>Label</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead>Routing Target & Health</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {channelsQuery.data!.channels.map((ch) => (
                <TableRow key={ch.id}>
                  <TableCell>
                    <Switch
                      aria-label={`Toggle ${ch.label}`}
                      checked={ch.enabled}
                      onCheckedChange={(checked) =>
                        updateChannelMutation.mutate({ channelId: ch.id, enabled: checked })
                      }
                    />
                  </TableCell>
                  <TableCell className="font-medium">{ch.label}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">{formatIdentifierLabel(ch.channelType)}</Badge>
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="flex flex-col gap-1">
                      <code className="text-muted-foreground">
                        {JSON.stringify(ch.config)}
                      </code>
                      {ch.failureReason ? (
                        <div className="flex items-center gap-2">
                          <span className="text-destructive">{ch.failureReason}</span>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              updateChannelMutation.mutate({
                                channelId: ch.id,
                                clearFailure: true,
                              })
                            }
                          >
                            <RotateCcw data-icon="inline-start" />
                            Clear
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${ch.label}`}
                      onClick={() => deleteChannelMutation.mutate(ch.id)}
                    >
                      <Trash2 />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </PageSection>

      <PageSection
        title="Scoped Integration Service API Keys"
        description="Independent channel consumers (Email, Slack, webhooks) authenticate strictly with Bearer spa_svc_... service tokens—never user Google OAuth cookies."
      >
        {newlyMintedRawKey ? (
          <Alert>
            <KeyRound aria-hidden="true" />
            <AlertTitle>Copy your new service token now (shown only once)</AlertTitle>
            <AlertDescription>
              <code className="break-all font-mono text-xs">{newlyMintedRawKey}</code>
            </AlertDescription>
          </Alert>
        ) : null}

        <form onSubmit={handleMintKey} className="rounded-lg border bg-muted/30 p-4">
          <FieldGroup>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="svc-name">Consumer Key Name</FieldLabel>
                <Input
                  id="svc-name"
                  placeholder="Production Slack Worker"
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  required
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="svc-scope">Channel Scope</FieldLabel>
                <Select value={keyScopePreset} onValueChange={setKeyScopePreset}>
                  <SelectTrigger id="svc-scope">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="email">Email Consumer Only</SelectItem>
                      <SelectItem value="slack">Slack Consumer Only</SelectItem>
                      <SelectItem value="webhook">Custom Webhook Consumer</SelectItem>
                      <SelectItem value="all">All Channels (integrations:consume:*)</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              {isOpsAdmin ? (
                <Field orientation="horizontal" className="pt-5">
                  <div className="flex flex-col">
                    <FieldLabel htmlFor="svc-global">Platform-Wide Key</FieldLabel>
                    <FieldDescription>Consume across all workspaces</FieldDescription>
                  </div>
                  <Switch
                    id="svc-global"
                    checked={keyGlobalScope}
                    onCheckedChange={setKeyGlobalScope}
                  />
                </Field>
              ) : null}
            </div>

            <div>
              <Button type="submit" size="sm" disabled={mintKeyMutation.isPending}>
                {mintKeyMutation.isPending ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <KeyRound data-icon="inline-start" />
                )}
                Generate Service Key
              </Button>
            </div>
          </FieldGroup>
        </form>

        {(keysQuery.data?.serviceKeys.length ?? 0) > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name & Prefix</TableHead>
                <TableHead>Scopes</TableHead>
                <TableHead>Boundary</TableHead>
                <TableHead>Last Used</TableHead>
                <TableHead className="text-right">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {keysQuery.data!.serviceKeys.map((k) => (
                <TableRow key={k.id}>
                  <TableCell>
                    <div className="flex flex-col">
                      <span className="font-medium">{k.name}</span>
                      <code className="text-xs text-muted-foreground">{k.keyPrefix}…</code>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {k.scopes.map((sc) => (
                        <Badge key={sc} variant="outline">
                          {sc}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={k.workspaceId === null ? 'default' : 'secondary'}>
                      {k.workspaceId === null ? 'Global Worker' : 'Workspace Scoped'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatUtcTimestamp(k.lastUsedAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    {k.revokedAt ? (
                      <Badge variant="destructive">Revoked</Badge>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={revokeKeyMutation.isPending}
                        onClick={() => revokeKeyMutation.mutate(k.id)}
                      >
                        <ShieldOff data-icon="inline-start" />
                        Revoke
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </PageSection>

      <PageSection
        title="Zero-Key Local Delivery Outbox"
        description="Captures formatted Email HTML/text and Slack Block Kit previews reported by local channel consumers when provider API keys are unset."
      >
        {(outboxQuery.data?.outbox.length ?? 0) === 0 ? (
          <EmptyState
            icon={Inbox}
            title="Local outbox is empty"
            description="Start the Email or Slack consumer worker without provider keys to inspect formatted alert previews here."
          />
        ) : (
          <div className="flex flex-col gap-3">
            {outboxQuery.data!.outbox.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-2 rounded-lg border bg-card p-4 text-card-foreground"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">
                      {formatIdentifierLabel(item.channelType)}
                    </Badge>
                    <SeverityBadge severity={item.severity} />
                    <span className="text-sm font-medium">
                      {item.payloadSnapshot.headline}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {formatUtcTimestamp(item.sentAt)}
                  </span>
                </div>
                <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs">
                  {JSON.stringify(item.devPreview, null, 2)}
                </pre>
              </div>
            ))}
          </div>
        )}
      </PageSection>
    </div>
  );
}
