import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  createDatabaseConnection,
  eq,
  runMigrations,
  seedDatabase,
  serviceApiKeys,
  sha256Hex,
  sources,
  users,
  workspaces,
  type DatabaseConnection,
} from '@sonrisa/db';
import { createApp } from '../src/app.ts';

function extractSessionCookie(setCookieHeader: string | string[] | undefined): string {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const found = list.find((c) => c.startsWith('sonrisa_session='));
  return found ? (found.split(';')[0] ?? '') : '';
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

let dbConn: DatabaseConnection | null = null;
let postgresAvailable = false;

{
  const probe = createDatabaseConnection();
  try {
    const client = await probe.pool.connect();
    await client.query('SELECT 1');
    client.release();
    dbConn = probe;
    postgresAvailable = true;
  } catch {
    postgresAvailable = false;
    await probe.close().catch(() => undefined);
  }
}

describe.runIf(postgresAvailable)('@sonrisa/api + @sonrisa/db Step 2 integration suite', () => {
  const testSlug = `vitest-ws-${Date.now()}`;
  const opsEmail = `vitest-ops-${Date.now()}@sonrisa.test`;
  const wsAdminEmail = `vitest-wsadmin-${Date.now()}@sonrisa.test`;
  const memberEmail = `vitest-member-${Date.now()}@sonrisa.test`;
  const emailSvcToken = `spa_svc_email_vitest_${Date.now()}`;
  const slackSvcToken = `spa_svc_slack_vitest_${Date.now()}`;

  let workspaceId = '';

  const testEnv: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'test',
    PORT: '4000',
    WEB_PORT: '5173',
    AUTH_DEV_BYPASS: 'true',
    BOOTSTRAP_WORKSPACE_NAME: 'Vitest Isolated Workspace',
    BOOTSTRAP_WORKSPACE_SLUG: testSlug,
    BOOTSTRAP_OPS_ADMIN_EMAILS: opsEmail,
    EMAIL_INTEGRATION_API_KEY: emailSvcToken,
    SLACK_INTEGRATION_API_KEY: slackSvcToken,
  };

  beforeAll(async () => {
    await runMigrations();
    const seeded = await seedDatabase(dbConn!.db, testEnv);
    workspaceId = seeded.workspaceId;
  });

  afterAll(async () => {
    if (dbConn && workspaceId) {
      await dbConn.db.delete(workspaces).where(eq(workspaces.id, workspaceId));
      await dbConn.db
        .delete(serviceApiKeys)
        .where(eq(serviceApiKeys.keyHash, sha256Hex(emailSvcToken)));
      await dbConn.db
        .delete(serviceApiKeys)
        .where(eq(serviceApiKeys.keyHash, sha256Hex(slackSvcToken)));
      await dbConn.db.delete(users).where(eq(users.email, opsEmail));
      await dbConn.db.delete(users).where(eq(users.email, wsAdminEmail));
      await dbConn.db.delete(users).where(eq(users.email, memberEmail));
      await dbConn.close();
    }
  });

  it('enforces Google OAuth pre-provisioned membership, RBAC, audit logs, confirmation math, service-token leasing, and click redirects', async () => {
    const app = createApp({
      db: dbConn!.db,
      pool: dbConn!.pool,
      env: testEnv,
      verifyGoogleAuthorizationCode: async (code) => {
        if (code === 'unlisted-google-code') {
          return {
            email: 'stranger@example.com',
            emailVerified: true,
            googleSub: `sub_stranger_${Date.now()}`,
            name: 'Unlisted User',
            avatarUrl: null,
          };
        }
        return {
          email: opsEmail,
          emailVerified: true,
          googleSub: `sub_ops_${Date.now()}`,
          name: 'Vitest Ops Admin',
          avatarUrl: null,
        };
      },
    });

    // 1. Unlisted Google account is rejected with 403 ACCESS_NOT_PROVISIONED
    const deniedCallback = await request(app)
      .get('/api/v1/auth/google/callback?code=unlisted-google-code&state=s1')
      .set('Cookie', ['sonrisa_oauth_state=s1'])
      .set('Accept', 'application/json');
    expect(deniedCallback.status).toBe(403);
    expect(deniedCallback.body.code).toBe('ACCESS_NOT_PROVISIONED');

    // 2. Pre-provisioned ops_admin succeeds via Google OAuth callback
    const opsCallback = await request(app)
      .get('/api/v1/auth/google/callback?code=valid-ops-code&state=s2')
      .set('Cookie', ['sonrisa_oauth_state=s2'])
      .set('Accept', 'application/json');
    expect(opsCallback.status).toBe(200);
    expect(opsCallback.body.session.user.isOpsAdmin).toBe(true);
    const opsCookie = extractSessionCookie(opsCallback.headers['set-cookie']);
    expect(opsCookie).toContain('sonrisa_session=');

    // 3. Strict auth plane isolation: user OAuth cookie rejected on /integrations, service token rejected on /admin
    const userOnIntegrations = await request(app)
      .post('/api/v1/integrations/dispatches/claim')
      .set('Cookie', [opsCookie])
      .send({ channelType: 'email' });
    expect(userOnIntegrations.status).toBe(403);
    expect(userOnIntegrations.body.code).toBe('USER_OAUTH_SESSION_NOT_ALLOWED');

    const svcOnAdmin = await request(app)
      .get('/api/v1/admin/sources')
      .set('Authorization', `Bearer ${emailSvcToken}`);
    expect(svcOnAdmin.status).toBe(403);
    expect(svcOnAdmin.body.code).toBe('SERVICE_TOKEN_NOT_ALLOWED_ON_USER_ROUTE');

    // 4. Ops Admin pre-provisions a workspace_admin and a member, and tunes a source (recording audit logs)
    const addWsAdmin = await request(app)
      .post('/api/v1/admin/members')
      .set('Cookie', [opsCookie])
      .send({ email: wsAdminEmail, role: 'workspace_admin' });
    expect(addWsAdmin.status).toBe(201);

    const addMember = await request(app)
      .post('/api/v1/admin/members')
      .set('Cookie', [opsCookie])
      .send({ email: memberEmail, role: 'member' });
    expect(addMember.status).toBe(201);

    // Workspace admin cannot mutate global source weight (403), Ops admin can (200 + audit log)
    const wsAdminLogin = await request(app)
      .post('/api/v1/auth/dev-login')
      .send({ email: wsAdminEmail });
    expect(wsAdminLogin.status).toBe(200);
    const wsAdminCookie = extractSessionCookie(wsAdminLogin.headers['set-cookie']);

    const allSources = await dbConn!.db.select().from(sources);
    const bbcSource = allSources.find((s) => s.slug === 'bbc-world-news-rss')!;
    const nprSource = allSources.find((s) => s.slug === 'npr-top-news-rss')!;

    const forbiddenGlobalPatch = await request(app)
      .patch(`/api/v1/admin/sources/${bbcSource.id}`)
      .set('Cookie', [wsAdminCookie])
      .send({ weight: 6 });
    expect(forbiddenGlobalPatch.status).toBe(403);

    const allowedGlobalPatch = await request(app)
      .patch(`/api/v1/admin/sources/${bbcSource.id}`)
      .set('Cookie', [opsCookie])
      .send({ weight: 5 });
    expect(allowedGlobalPatch.status).toBe(200);

    const auditLogsRes = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set('Cookie', [opsCookie]);
    expect(auditLogsRes.status).toBe(200);
    expect(auditLogsRes.body.auditLogs.length).toBeGreaterThanOrEqual(3);

    // 5. Member creates a flat alert rule for breaking_news
    const memberLogin = await request(app)
      .post('/api/v1/auth/dev-login')
      .send({ email: memberEmail });
    expect(memberLogin.status).toBe(200);
    const memberCookie = extractSessionCookie(memberLogin.headers['set-cookie']);

    const destsRes = await request(app)
      .get('/api/v1/rules/destinations')
      .set('Cookie', [memberCookie]);
    const emailDest = destsRes.body.destinations.find(
      (d: { channelType: string }) => d.channelType === 'email',
    );
    expect(emailDest).toBeTruthy();

    const createRuleRes = await request(app)
      .post('/api/v1/rules')
      .set('Cookie', [memberCookie])
      .send({
        name: 'Central Bank Rate Decisions',
        category: 'breaking_news',
        keywordOrTopic: 'interest rate',
        latencyOverrideSeconds: 0,
        destinationIds: [emailDest.id],
      });
    expect(createRuleRes.status).toBe(201);

    // 6. Multi-source confirmation & revision deduplication (with ZERO channel workers running!)
    const fpOverride = `rate-cut-${Date.now()}`;
    const firstReport = await request(app)
      .post('/api/v1/admin/test-events')
      .set('Cookie', [opsCookie])
      .send({
        sourceId: bbcSource.id,
        sourceUrl: 'https://www.bbc.com/news/business-rate-cut-1',
        title: 'Central bank announces surprise interest rate cut',
        category: 'breaking_news',
        topics: ['interest rate'],
        entities: ['ECB'],
        severity: 'standard',
        fingerprintOverride: fpOverride,
      });
    expect(firstReport.status).toBe(201);
    // Standard severity requires >= 2 distinct sources AND combined weight >= 8
    expect(firstReport.body.dedupGroup.confirmationState).toBe('unconfirmed');
    expect(firstReport.body.dispatchesCreated).toHaveLength(0);

    // Second distinct source (NPR weight 5 + BBC weight 5 = 10 >= 8, 2 sources) -> CONFIRMED!
    const secondReport = await request(app)
      .post('/api/v1/admin/test-events')
      .set('Cookie', [opsCookie])
      .send({
        sourceId: nprSource.id,
        sourceUrl: 'https://www.npr.org/rate-cut-corroboration',
        title: 'ECB surprises markets with emergency interest rate cut',
        category: 'breaking_news',
        topics: ['interest rate'],
        entities: ['ECB'],
        severity: 'standard',
        fingerprintOverride: fpOverride,
      });
    expect(secondReport.status).toBe(201);
    expect(secondReport.body.dedupGroup.confirmationState).toBe('confirmed');
    expect(secondReport.body.dedupGroup.combinedWeight).toBe(10);
    expect(secondReport.body.dispatchesCreated.length).toBeGreaterThanOrEqual(1);

    // Same-source revision must NOT double-count weight or emit duplicate dispatches
    const sameSourceRevision = await request(app)
      .post('/api/v1/admin/test-events')
      .set('Cookie', [opsCookie])
      .send({
        sourceId: nprSource.id,
        sourceUrl: 'https://www.npr.org/rate-cut-corroboration-v2',
        title: 'Updated: ECB surprises markets with 50bps interest rate cut',
        category: 'breaking_news',
        topics: ['interest rate'],
        entities: ['ECB'],
        severity: 'standard',
        fingerprintOverride: fpOverride,
      });
    expect(sameSourceRevision.body.dedupGroup.combinedWeight).toBe(10);
    expect(sameSourceRevision.body.dispatchesCreated).toHaveLength(0);

    // 7. Scoped service-token lease claim (`FOR UPDATE SKIP LOCKED`) & delivery report
    const crossScopeClaim = await request(app)
      .post('/api/v1/integrations/dispatches/claim')
      .set('Authorization', `Bearer ${slackSvcToken}`)
      .send({ channelType: 'email', batchSize: 5 });
    expect(crossScopeClaim.status).toBe(403);

    const claimRes = await request(app)
      .post('/api/v1/integrations/dispatches/claim')
      .set('Authorization', `Bearer ${emailSvcToken}`)
      .send({ channelType: 'email', batchSize: 10, leaseSeconds: 60 });
    expect(claimRes.status).toBe(200);
    const ourDispatch = claimRes.body.dispatches.find(
      (d: { payload: { workspaceId: string } }) => d.payload.workspaceId === workspaceId,
    );
    expect(ourDispatch).toBeTruthy();
    expect(ourDispatch.payload.attributionLines.length).toBeGreaterThanOrEqual(2);

    const reportRes = await request(app)
      .post(`/api/v1/integrations/dispatches/${ourDispatch.dispatchId}/report`)
      .set('Authorization', `Bearer ${emailSvcToken}`)
      .send({
        status: 'sent',
        providerMessageId: 'msg_test_123',
        devPreview: { subject: ourDispatch.payload.headline },
      });
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.dispatch.status).toBe('sent');

    // 8. Click-tracking redirect (302) & CTR update on stats dashboard
    const trackedUrl = new URL(ourDispatch.payload.sources[0].trackedUrl);
    const clickRes = await request(app).get(trackedUrl.pathname);
    expect(clickRes.status).toBe(302);
    expect(clickRes.headers.location).toBe('https://www.bbc.com/news/business-rate-cut-1');

    // Give fire-and-forget click insert a brief tick before querying stats
    await new Promise((r) => setTimeout(r, 50));

    const statsRes = await request(app).get('/api/v1/admin/stats').set('Cookie', [opsCookie]);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.funnel.dispatchesSentCount).toBeGreaterThanOrEqual(1);
    expect(statsRes.body.funnel.totalLinkClicksCount).toBeGreaterThanOrEqual(1);
  });
});
