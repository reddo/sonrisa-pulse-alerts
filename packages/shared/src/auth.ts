import { z } from 'zod';

/**
 * Workspace-scoped membership roles stored in `workspace_members`
 * Platform-wide `ops_admin` is stored on `users.isOpsAdmin` via DB/bootstrap allowlist.
 */
export const WorkspaceRoleSchema = z.enum(['workspace_admin', 'member']);
export type WorkspaceRole = z.infer<typeof WorkspaceRoleSchema>;

export const EffectiveUserRoleSchema = z.enum(['ops_admin', 'workspace_admin', 'member']);
export type EffectiveUserRole = z.infer<typeof EffectiveUserRoleSchema>;

export const WorkspaceMembershipSummarySchema = z.object({
  workspaceId: z.uuid(),
  workspaceName: z.string(),
  workspaceSlug: z.string(),
  role: WorkspaceRoleSchema,
});
export type WorkspaceMembershipSummary = z.infer<typeof WorkspaceMembershipSummarySchema>;

export const AuthenticatedUserSessionSchema = z.object({
  user: z.object({
    id: z.uuid(),
    email: z.email(),
    name: z.string().nullable(),
    avatarUrl: z.url().nullable(),
    isOpsAdmin: z.boolean(),
  }),
  activeWorkspace: WorkspaceMembershipSummarySchema,
  memberships: z.array(WorkspaceMembershipSummarySchema),
  devBypassEnabled: z.boolean(),
});
export type AuthenticatedUserSession = z.infer<typeof AuthenticatedUserSessionSchema>;

/**
 * Scoped Service Token permissions for independent integration consumers.
 * Never interchangeable with user Google OAuth sessions.
 */
export const ServiceTokenScopeSchema = z.string().regex(
  /^integrations:(consume:([a-z0-9_-]+|\*)|report)$/,
  { error: 'Invalid service token scope format' },
);
export type ServiceTokenScope = z.infer<typeof ServiceTokenScopeSchema>;

export const NormalizedEmailSchema = z.string().trim().toLowerCase().pipe(z.email());

export const PreProvisionMemberInputSchema = z.object({
  email: NormalizedEmailSchema,
  role: WorkspaceRoleSchema.default('member'),
});
export type PreProvisionMemberInput = z.infer<typeof PreProvisionMemberInputSchema>;

export const CreateServiceApiKeyInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  scopes: z.array(ServiceTokenScopeSchema).min(1),
  workspaceId: z.uuid().nullable().default(null),
});
export type CreateServiceApiKeyInput = z.infer<typeof CreateServiceApiKeyInputSchema>;
