import {
  and,
  appSessions,
  eq,
  generateSessionToken,
  gt,
  isNull,
  sha256Hex,
  users,
  workspaceMembers,
  workspaces,
  type DbClient,
  type DbExecutor,
} from '@sonrisa/db';
import {
  RuntimeEnv,
  type AuthenticatedUserSession,
  type RawEnvMap,
  type WorkspaceMembershipSummary,
} from '@sonrisa/shared';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export class AccessNotProvisionedError extends Error {
  public readonly email: string;
  constructor(email: string) {
    super(
      `No workspace membership has been provisioned for "${email}". Ask a Workspace or Ops Admin to add your email.`,
    );
    this.name = 'AccessNotProvisionedError';
    this.email = email;
  }
}

export function isDevAuthBypassAllowed(env: RawEnvMap | RuntimeEnv): boolean {
  const runtimeEnv = env instanceof RuntimeEnv ? env : RuntimeEnv.from(env);
  return runtimeEnv.isDevAuthBypassAllowed();
}

async function loadMembershipsForEmail(
  executor: DbExecutor,
  normalizedEmail: string,
): Promise<WorkspaceMembershipSummary[]> {
  return executor
    .select({
      workspaceId: workspaces.id,
      workspaceName: workspaces.name,
      workspaceSlug: workspaces.slug,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(eq(workspaceMembers.email, normalizedEmail));
}

export async function provisionSessionForVerifiedIdentity(
  db: DbClient,
  identity: {
    email: string;
    googleSub?: string;
    name?: string | null;
    avatarUrl?: string | null;
  },
  runtimeEnv: RuntimeEnv,
): Promise<{ rawSessionToken: string; expiresAt: Date; session: AuthenticatedUserSession }> {
  return db.transaction(async (tx) => {
    const normalizedEmail = identity.email.trim().toLowerCase();

    let [existingUser] = await tx
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    let memberships = await loadMembershipsForEmail(tx, normalizedEmail);

    if (memberships.length === 0 && existingUser?.isOpsAdmin) {
      const [firstWs] = await tx.select().from(workspaces).limit(1);
      if (firstWs) {
        await tx.insert(workspaceMembers).values({
          workspaceId: firstWs.id,
          email: normalizedEmail,
          userId: existingUser.id,
          role: 'workspace_admin',
        });
        memberships = await loadMembershipsForEmail(tx, normalizedEmail);
      }
    }

    if (memberships.length === 0) {
      throw new AccessNotProvisionedError(normalizedEmail);
    }

    const now = new Date();
    if (!existingUser) {
      const [created] = await tx
        .insert(users)
        .values({
          email: normalizedEmail,
          googleSub: identity.googleSub ?? null,
          name: identity.name ?? normalizedEmail.split('@')[0] ?? null,
          avatarUrl: identity.avatarUrl ?? null,
          isOpsAdmin: false,
          lastLoginAt: now,
        })
        .returning();
      existingUser = created!;
    } else {
      const [updated] = await tx
        .update(users)
        .set({
          googleSub: identity.googleSub ?? existingUser.googleSub,
          name: identity.name ?? existingUser.name,
          avatarUrl: identity.avatarUrl ?? existingUser.avatarUrl,
          lastLoginAt: now,
        })
        .where(eq(users.id, existingUser.id))
        .returning();
      existingUser = updated!;
    }

    await tx
      .update(workspaceMembers)
      .set({ userId: existingUser.id })
      .where(and(eq(workspaceMembers.email, normalizedEmail), isNull(workspaceMembers.userId)));

    const activeWorkspace = memberships[0]!;
    const { rawToken, tokenHash } = generateSessionToken();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

    await tx.insert(appSessions).values({
      id: tokenHash,
      userId: existingUser.id,
      activeWorkspaceId: activeWorkspace.workspaceId,
      expiresAt,
    });

    return {
      rawSessionToken: rawToken,
      expiresAt,
      session: {
        user: {
          id: existingUser.id,
          email: existingUser.email,
          name: existingUser.name,
          avatarUrl: existingUser.avatarUrl,
          isOpsAdmin: existingUser.isOpsAdmin,
        },
        activeWorkspace,
        memberships,
        devBypassEnabled: runtimeEnv.isDevAuthBypassAllowed(),
      },
    };
  });
}

export async function resolveAuthenticatedSession(
  db: DbClient,
  rawSessionToken: string,
  runtimeEnv: RuntimeEnv,
): Promise<AuthenticatedUserSession | null> {
  const tokenHash = sha256Hex(rawSessionToken);
  const now = new Date();

  const [sessionRow] = await db
    .select({
      sessionId: appSessions.id,
      activeWorkspaceId: appSessions.activeWorkspaceId,
      userId: users.id,
      email: users.email,
      name: users.name,
      avatarUrl: users.avatarUrl,
      isOpsAdmin: users.isOpsAdmin,
    })
    .from(appSessions)
    .innerJoin(users, eq(appSessions.userId, users.id))
    .where(and(eq(appSessions.id, tokenHash), gt(appSessions.expiresAt, now)))
    .limit(1);

  if (!sessionRow) {
    return null;
  }

  const memberships = await loadMembershipsForEmail(db, sessionRow.email);
  if (memberships.length === 0) {
    return null;
  }

  let activeWorkspace = memberships.find(
    (m) => m.workspaceId === sessionRow.activeWorkspaceId,
  );
  if (!activeWorkspace) {
    activeWorkspace = memberships[0]!;
    await db
      .update(appSessions)
      .set({ activeWorkspaceId: activeWorkspace.workspaceId })
      .where(eq(appSessions.id, tokenHash));
  }

  return {
    user: {
      id: sessionRow.userId,
      email: sessionRow.email,
      name: sessionRow.name,
      avatarUrl: sessionRow.avatarUrl,
      isOpsAdmin: sessionRow.isOpsAdmin,
    },
    activeWorkspace,
    memberships,
    devBypassEnabled: runtimeEnv.isDevAuthBypassAllowed(),
  };
}
