import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Tags, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { EventCategorySchema, type EventCategory } from '@sonrisa/shared';
import { EmptyState } from '@/components/feedback/EmptyState';
import { PageLoadingSkeleton } from '@/components/feedback/PageLoadingSkeleton';
import { PageSection } from '@/components/layout/PageSection';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatIdentifierLabel } from '@/helpers/format-label';
import { adminMutations, adminQueries } from '@/lib/queries/admin.queries';
import { queryKeys } from '@/lib/queries/query-keys';

export interface TopicsAdminTabProps {
  isOpsAdmin: boolean;
}

export function TopicsAdminTab({ isOpsAdmin }: TopicsAdminTabProps) {
  const queryClient = useQueryClient();
  const topicsQuery = useQuery(adminQueries.topics());

  const [label, setLabel] = useState('');
  const [slug, setSlug] = useState('');
  const [category, setCategory] = useState<EventCategory>('breaking_news');
  const [keywordsRaw, setKeywordsRaw] = useState('');
  const [scope, setScope] = useState<'global' | 'workspace'>('workspace');

  const createMutation = useMutation({
    mutationFn: () => {
      const keywords = keywordsRaw
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);
      const computedSlug =
        slug.trim() ||
        label
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-');

      return adminMutations.createTopic({
        slug: computedSlug,
        label: label.trim(),
        category,
        keywords,
        scope: isOpsAdmin ? scope : 'workspace',
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.admin.topics() });
      setLabel('');
      setSlug('');
      setKeywordsRaw('');
      toast.success('Topic dictionary created');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Unable to create topic');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (topicId: string) => adminMutations.deleteTopic(topicId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.admin.topics() });
      toast.success('Topic deleted');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Unable to delete topic');
    },
  });

  function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!label.trim() || !keywordsRaw.trim()) {
      toast.error('Provide a label and at least one comma-separated keyword.');
      return;
    }
    createMutation.mutate();
  }

  return (
    <div className="flex flex-col gap-6">
      <PageSection
        title="Add Topic Dictionary"
        description="Canonical topics tag normalized events during ingestion and help standardize alert rules."
      >
        <form onSubmit={handleCreate}>
          <FieldGroup>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field>
                <FieldLabel htmlFor="topic-label">Topic Label</FieldLabel>
                <Input
                  id="topic-label"
                  placeholder="Semiconductor Supply"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  required
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="topic-slug">Slug (optional)</FieldLabel>
                <Input
                  id="topic-slug"
                  placeholder="semiconductor-supply"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="topic-category">Category</FieldLabel>
                <Select
                  value={category}
                  onValueChange={(v) => setCategory(v as EventCategory)}
                >
                  <SelectTrigger id="topic-category">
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

              {isOpsAdmin ? (
                <Field>
                  <FieldLabel htmlFor="topic-scope">Scope</FieldLabel>
                  <Select
                    value={scope}
                    onValueChange={(v) => setScope(v as 'global' | 'workspace')}
                  >
                    <SelectTrigger id="topic-scope">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="workspace">Workspace Topic</SelectItem>
                        <SelectItem value="global">Global Canonical (Ops)</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              ) : null}
            </div>

            <Field>
              <FieldLabel htmlFor="topic-keywords">Keywords (comma-separated)</FieldLabel>
              <Input
                id="topic-keywords"
                placeholder="tsmc, foundry, wafer, lithography, export controls"
                value={keywordsRaw}
                onChange={(e) => setKeywordsRaw(e.target.value)}
                required
              />
              <FieldDescription>
                Incoming feed headlines and summaries matching any keyword receive this topic tag.
              </FieldDescription>
            </Field>

            <div>
              <Button type="submit" size="sm" disabled={createMutation.isPending}>
                {createMutation.isPending ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <Plus data-icon="inline-start" />
                )}
                Add Topic
              </Button>
            </div>
          </FieldGroup>
        </form>
      </PageSection>

      <PageSection
        title="Active Topics"
        description="Global canonical topics (managed by Ops Admins) and custom workspace topics."
      >
        {topicsQuery.isLoading ? (
          <PageLoadingSkeleton sections={1} label="Loading topics" />
        ) : (topicsQuery.data?.topics.length ?? 0) === 0 ? (
          <EmptyState
            icon={Tags}
            title="No topics configured"
            description="Create a topic above to tag events automatically."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Scope</TableHead>
                <TableHead>Label & Slug</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Keywords</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {topicsQuery.data!.topics.map((topic) => {
                const isGlobal = topic.workspaceId === null;
                const canDelete = !isGlobal || isOpsAdmin;
                return (
                  <TableRow key={topic.id}>
                    <TableCell>
                      <Badge variant={isGlobal ? 'default' : 'secondary'}>
                        {isGlobal ? 'Global' : 'Workspace'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-medium">{topic.label}</span>
                        <span className="text-xs text-muted-foreground">{topic.slug}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{formatIdentifierLabel(topic.category)}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {topic.keywords.map((kw) => (
                          <Badge key={kw} variant="secondary">
                            {kw}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      {canDelete ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete ${topic.label}`}
                          disabled={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(topic.id)}
                        >
                          <Trash2 />
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </PageSection>
    </div>
  );
}
