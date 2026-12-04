import PgBoss from 'pg-boss';
import { resolveServiceUrls } from '@sonrisa/shared';

export const CORE_QUEUES = {
  EVENT_EVALUATE: 'event.evaluate',
} as const;

export interface EvaluateEventJobPayload {
  rawEventDraftId?: string;
  canonicalEventId: string;
}

export interface CoreJobQueue {
  start(): Promise<void>;
  stop(): Promise<void>;
  publish<T extends object>(
    queueName: string,
    payload: T,
    options?: { priority?: number; startAfterSeconds?: number; singletonKey?: string },
  ): Promise<string | null>;
  subscribe<T extends object>(
    queueName: string,
    handler: (payload: T) => Promise<void>,
  ): Promise<void>;
}

/**
 * PostgreSQL-backed `pg-boss` queue implementation for v1 minimal footprint.
 * Keeps queue mechanics behind `CoreJobQueue` so BullMQ + Redis can swap in later if needed.
 */
export class PgBossCoreQueue implements CoreJobQueue {
  private readonly boss: PgBoss;
  private started = false;

  constructor(connectionString?: string) {
    const url = connectionString ?? resolveServiceUrls(process.env).databaseUrl;
    this.boss = new PgBoss({
      connectionString: url,
      schema: 'pgboss',
    });
  }

  async start(): Promise<void> {
    if (!this.started) {
      await this.boss.start();
      await this.boss.createQueue(CORE_QUEUES.EVENT_EVALUATE);
      this.started = true;
    }
  }

  async stop(): Promise<void> {
    if (this.started) {
      await this.boss.stop({ graceful: true });
      this.started = false;
    }
  }

  async publish<T extends object>(
    queueName: string,
    payload: T,
    options?: { priority?: number; startAfterSeconds?: number; singletonKey?: string },
  ): Promise<string | null> {
    await this.start();
    await this.boss.createQueue(queueName);
    return this.boss.send(queueName, payload, {
      priority: options?.priority,
      startAfter: options?.startAfterSeconds,
      singletonKey: options?.singletonKey,
    });
  }

  async subscribe<T extends object>(
    queueName: string,
    handler: (payload: T) => Promise<void>,
  ): Promise<void> {
    await this.start();
    await this.boss.createQueue(queueName);
    await this.boss.work<T>(queueName, async (jobs) => {
      for (const job of jobs) {
        await handler(job.data);
      }
    });
  }
}

/**
 * Lightweight in-memory queue adapter for unit tests.
 */
export class InMemoryCoreQueue implements CoreJobQueue {
  public readonly published: Array<{ queueName: string; payload: unknown }> = [];
  private readonly handlers = new Map<string, Array<(payload: unknown) => Promise<void>>>();

  async start(): Promise<void> {}
  async stop(): Promise<void> {}

  async publish<T extends object>(queueName: string, payload: T): Promise<string | null> {
    this.published.push({ queueName, payload });
    const queueHandlers = this.handlers.get(queueName) ?? [];
    for (const h of queueHandlers) {
      await h(payload);
    }
    return `mem_${this.published.length}`;
  }

  async subscribe<T extends object>(
    queueName: string,
    handler: (payload: T) => Promise<void>,
  ): Promise<void> {
    const existing = this.handlers.get(queueName) ?? [];
    existing.push(handler as (payload: unknown) => Promise<void>);
    this.handlers.set(queueName, existing);
  }
}
