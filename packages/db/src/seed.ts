import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, eq, isNull } from 'drizzle-orm';
import { ENV_KEYS, RuntimeEnv } from '@sonrisa/shared';
import { createDatabaseConnection, type DbClient } from './client.ts';
import { sha256Hex } from './helpers/crypto.ts';
import {
  alertRuleDestinations,
  alertRules,
  channelDestinations,
  serviceApiKeys,
  sources,
  topics,
  users,
  workspaceMembers,
  workspaces,
} from './schema.ts';
import { buildDefaultFreeSources, DEFAULT_GLOBAL_TOPICS } from './seed-data.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface SeedResult {
  workspaceId: string;
  workspaceSlug: string;
  opsAdminEmails: string[];
  sourcesSeeded: number;
  topicsSeeded: number;
  serviceKeysSeeded: number;
}

/**
 * Idempotently bootstraps initial workspace, `BOOTSTRAP_OPS_ADMIN_EMAILS` accounts,
 * dev scoped service tokens, free source catalog, canonical topics, and starter rule.
 * Safe to run repeatedly across restarts without overwriting operator customizations.
 */
export async function seedDatabase(
  db: DbClient,
  env: NodeJS.ProcessEnv = process.env,
): Promise<SeedResult> {
  const runtimeEnv = RuntimeEnv.from(env);
  const workspaceName = runtimeEnv.getStringOrDefault(
    ENV_KEYS.BOOTSTRAP_WORKSPACE_NAME,
    'Sonrisa HQ',
  );
  const workspaceSlug = runtimeEnv
    .getStringOrDefault(ENV_KEYS.BOOTSTRAP_WORKSPACE_SLUG, 'sonrisa-hq')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-');

  const rawOpsEmails = runtimeEnv
    .getStringOrDefault(ENV_KEYS.BOOTSTRAP_OPS_ADMIN_EMAILS, 'ops@sonrisa.dev')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const opsAdminEmails = rawOpsEmails.length > 0 ? rawOpsEmails : ['ops@sonrisa.dev'];

  // 1. Upsert Bootstrap Workspace
  let [workspace] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.slug, workspaceSlug))
    .limit(1);

  if (!workspace) {
    const [created] = await db
      .insert(workspaces)
      .values({ name: workspaceName, slug: workspaceSlug })
      .returning();
    workspace = created!;
  }

  // 2. Upsert Ops Admin Users & Workspace Memberships
  let primaryOpsUserId: string | null = null;
  for (const email of opsAdminEmails) {
    let [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user) {
      const [created] = await db
        .insert(users)
        .values({
          email,
          name: email.split('@')[0] ?? 'Ops Admin',
          isOpsAdmin: true,
        })
        .returning();
      user = created!;
    } else if (!user.isOpsAdmin) {
      await db.update(users).set({ isOpsAdmin: true }).where(eq(users.id, user.id));
    }

    if (!primaryOpsUserId) {
      primaryOpsUserId = user.id;
    }

    const [existingMember] = await db
      .select()
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.email, email)),
      )
      .limit(1);

    if (!existingMember) {
      await db.insert(workspaceMembers).values({
        workspaceId: workspace.id,
        email,
        userId: user.id,
        role: 'workspace_admin',
      });
    }
  }

  // Pre-provision a sample standard `member` account for local RBAC verification
  const demoMemberEmail = 'member@sonrisa.dev';
  const [existingDemoMember] = await db
    .select()
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspace.id),
        eq(workspaceMembers.email, demoMemberEmail),
      ),
    )
    .limit(1);

  if (!existingDemoMember) {
    await db.insert(workspaceMembers).values({
      workspaceId: workspace.id,
      email: demoMemberEmail,
      role: 'member',
      createdByUserId: primaryOpsUserId,
    });
  }

  // 3. Register Dev Scoped Service API Keys for Independent Channel Consumers
  let serviceKeysSeeded = 0;
  const devServiceKeyConfigs = [
    {
      rawKey: runtimeEnv.getString(ENV_KEYS.EMAIL_INTEGRATION_API_KEY),
      name: 'Default Email Consumer Worker Key',
      scopes: ['integrations:consume:email', 'integrations:report'],
    },
    {
      rawKey: runtimeEnv.getString(ENV_KEYS.SLACK_INTEGRATION_API_KEY),
      name: 'Default Slack Consumer Worker Key',
      scopes: ['integrations:consume:slack', 'integrations:report'],
    },
  ];

  for (const cfg of devServiceKeyConfigs) {
    if (!cfg.rawKey) continue;
    const keyHash = sha256Hex(cfg.rawKey);
    const [existingKey] = await db
      .select()
      .from(serviceApiKeys)
      .where(eq(serviceApiKeys.keyHash, keyHash))
      .limit(1);

    if (!existingKey) {
      await db.insert(serviceApiKeys).values({
        name: cfg.name,
        keyPrefix: cfg.rawKey.slice(0, 18),
        keyHash,
        scopes: cfg.scopes,
        workspaceId: null,
        createdByUserId: primaryOpsUserId,
      });
      serviceKeysSeeded++;
    }
  }

  // 4. Upsert Default Free Data Sources Catalog
  let sourcesSeeded = 0;
  for (const src of buildDefaultFreeSources(env)) {
    const [existing] = await db
      .select({ id: sources.id })
      .from(sources)
      .where(eq(sources.slug, src.slug))
      .limit(1);

    if (!existing) {
      await db.insert(sources).values(src);
      sourcesSeeded++;
    }
  }

  // 5. Upsert Global Canonical Topics
  let topicsSeeded = 0;
  for (const t of DEFAULT_GLOBAL_TOPICS) {
    const [existingTopic] = await db
      .select({ id: topics.id })
      .from(topics)
      .where(and(isNull(topics.workspaceId), eq(topics.slug, t.slug)))
      .limit(1);

    if (!existingTopic) {
      await db.insert(topics).values({
        workspaceId: null,
        slug: t.slug,
        label: t.label,
        category: t.category,
        keywords: t.keywords,
        enabled: true,
      });
      topicsSeeded++;
    }
  }

  // 6. Seed Default Channel Destinations & Starter Alert Rule (if workspace has none yet)
  const existingDests = await db
    .select()
    .from(channelDestinations)
    .where(eq(channelDestinations.workspaceId, workspace.id));

  let emailDestId = existingDests.find((d) => d.channelType === 'email')?.id;
  if (!emailDestId) {
    const [createdEmail] = await db
      .insert(channelDestinations)
      .values({
        workspaceId: workspace.id,
        channelType: 'email',
        label: 'Ops Team Email Digest',
        enabled: true,
        config: { emailAddress: opsAdminEmails[0]! },
      })
      .returning();
    emailDestId = createdEmail!.id;
  }

  let slackDestId = existingDests.find((d) => d.channelType === 'slack')?.id;
  if (!slackDestId) {
    const [createdSlack] = await db
      .insert(channelDestinations)
      .values({
        workspaceId: workspace.id,
        channelType: 'slack',
        label: '#pulse-critical-alerts (Slack Opt-In)',
        enabled: true,
        config: {
          slackWorkspaceId: 'T00SONRISA',
          slackChannelId: 'C00PULSE01',
          slackChannelName: '#pulse-critical-alerts',
        },
      })
      .returning();
    slackDestId = createdSlack!.id;
  }

  const existingRules = await db
    .select({ id: alertRules.id })
    .from(alertRules)
    .where(eq(alertRules.workspaceId, workspace.id))
    .limit(1);

  if (existingRules.length === 0 && primaryOpsUserId) {
    const [starterRule] = await db
      .insert(alertRules)
      .values({
        workspaceId: workspace.id,
        createdByUserId: primaryOpsUserId,
        name: 'Major Earthquakes (M >= 5.5)',
        enabled: true,
        category: 'natural_disaster',
        keywordOrTopic: 'earthquake',
        entity: null,
        region: null,
        threshold: { metric: 'magnitude', operator: 'gte', value: 5.5 },
        cadence: 'realtime',
        latencyOverrideSeconds: null,
      })
      .returning();

    if (starterRule) {
      await db.insert(alertRuleDestinations).values([
        { ruleId: starterRule.id, destinationId: emailDestId },
        { ruleId: starterRule.id, destinationId: slackDestId },
      ]);
    }
  }

  return {
    workspaceId: workspace.id,
    workspaceSlug: workspace.slug,
    opsAdminEmails,
    sourcesSeeded,
    topicsSeeded,
    serviceKeysSeeded,
  };
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  dotenv.config();
  dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

  const conn = createDatabaseConnection();
  seedDatabase(conn.db, process.env)
    .then((summary) => {
      console.log(
        `[@sonrisa/db:seed] Seeded workspace "${summary.workspaceSlug}" (ops_admins: ${summary.opsAdminEmails.join(', ')}, new sources: ${summary.sourcesSeeded}, new topics: ${summary.topicsSeeded}, new service keys: ${summary.serviceKeysSeeded}).`,
      );
    })
    .catch((err) => {
      console.error('[@sonrisa/db:seed] Seed failed:', err);
      process.exit(1);
    })
    .finally(() => conn.close());
}
