import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import {
  PreProvisionMemberInputSchema,
  WorkspaceRoleSchema,
  type WorkspaceRole,
} from '@sonrisa/shared';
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
import { formatUtcTimestamp } from '@/helpers/format-telemetry';
import { adminMutations, adminQueries } from '@/lib/queries/admin.queries';
import { queryKeys } from '@/lib/queries/query-keys';

export function MembersAdminTab() {
  const queryClient = useQueryClient();
  const membersQuery = useQuery(adminQueries.members());

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<WorkspaceRole>('member');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const addMutation = useMutation({
    mutationFn: () => {
      const parsed = PreProvisionMemberInputSchema.safeParse({ email, role });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? 'Enter a valid Google email.');
      }
      return adminMutations.preProvisionMember(parsed.data);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.members() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.auth.devPersonas() }),
      ]);
      setEmail('');
      setErrorMsg(null);
      toast.success('Google email pre-provisioned for workspace access');
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Unable to pre-provision member';
      setErrorMsg(msg);
      toast.error(msg);
    },
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ memberId, nextRole }: { memberId: string; nextRole: WorkspaceRole }) =>
      adminMutations.updateMemberRole(memberId, nextRole),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.admin.members() });
      toast.success('Member role updated');
    },
  });

  const removeMutation = useMutation({
    mutationFn: (memberId: string) => adminMutations.removeMember(memberId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.admin.members() });
      toast.success('Member access removed');
    },
  });

  function handleAdd(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    addMutation.mutate();
  }

  return (
    <div className="flex flex-col gap-6">
      <PageSection
        title="Pre-Provision Workspace Member"
        description="Add a user's Google account email and role to workspace_members. They will be granted access automatically on their next Google OAuth sign-in."
      >
        <form onSubmit={handleAdd}>
          <FieldGroup>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field data-invalid={errorMsg ? true : undefined} className="sm:col-span-2">
                <FieldLabel htmlFor="mem-email">Google Account Email</FieldLabel>
                <Input
                  id="mem-email"
                  type="email"
                  placeholder="teammate@company.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  aria-invalid={errorMsg ? true : undefined}
                  required
                />
                {errorMsg ? <FieldDescription>{errorMsg}</FieldDescription> : null}
              </Field>

              <Field>
                <FieldLabel htmlFor="mem-role">Workspace Role</FieldLabel>
                <Select value={role} onValueChange={(v) => setRole(v as WorkspaceRole)}>
                  <SelectTrigger id="mem-role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {WorkspaceRoleSchema.options.map((r) => (
                        <SelectItem key={r} value={r}>
                          {formatIdentifierLabel(r)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <div>
              <Button type="submit" size="sm" disabled={addMutation.isPending}>
                {addMutation.isPending ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <UserPlus data-icon="inline-start" />
                )}
                Pre-Provision Email
              </Button>
            </div>
          </FieldGroup>
        </form>
      </PageSection>

      <PageSection
        title="Provisioned Workspace Members"
        description="Users authorized to sign in and access this workspace."
      >
        {membersQuery.isLoading ? (
          <PageLoadingSkeleton sections={1} label="Loading workspace members" />
        ) : (membersQuery.data?.members.length ?? 0) === 0 ? (
          <EmptyState
            icon={Users}
            title="No workspace members found"
            description="Pre-provision a Google email above."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email & Name</TableHead>
                <TableHead>Workspace Role</TableHead>
                <TableHead>OAuth Status</TableHead>
                <TableHead>Last Login</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {membersQuery.data!.members.map((mem) => (
                <TableRow key={mem.id}>
                  <TableCell>
                    <div className="flex flex-col">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{mem.email}</span>
                        {mem.isOpsAdmin ? <Badge>Ops Admin</Badge> : null}
                      </div>
                      {mem.userName ? (
                        <span className="text-xs text-muted-foreground">{mem.userName}</span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="w-48">
                    <Select
                      value={mem.role}
                      onValueChange={(nextRole) =>
                        updateRoleMutation.mutate({
                          memberId: mem.id,
                          nextRole: nextRole as WorkspaceRole,
                        })
                      }
                    >
                      <SelectTrigger aria-label={`Role for ${mem.email}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {WorkspaceRoleSchema.options.map((r) => (
                            <SelectItem key={r} value={r}>
                              {formatIdentifierLabel(r)}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <Badge variant={mem.userId ? 'secondary' : 'outline'}>
                      {mem.userId ? 'Linked' : 'Awaiting First Sign-In'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatUtcTimestamp(mem.lastLoginAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${mem.email}`}
                      disabled={removeMutation.isPending}
                      onClick={() => removeMutation.mutate(mem.id)}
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
    </div>
  );
}
