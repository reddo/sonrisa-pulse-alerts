import type {
  AdminStatsScope,
  ConfirmationState,
  EventCategory,
  Severity,
} from '@sonrisa/shared';

export interface EventGroupsFilterKey {
  category?: EventCategory;
  confirmationState?: ConfirmationState;
  severity?: Severity;
  limit?: number;
}

/**
 * Hierarchical, JSON-serializable TanStack Query key factory (`qk-factory-pattern`).
 * Every query and invalidation call MUST reference `queryKeys` rather than inline arrays.
 */
export const queryKeys = {
  health: {
    all: () => ['health'] as const,
    status: () => [...queryKeys.health.all(), 'status'] as const,
  },
  auth: {
    all: () => ['auth'] as const,
    config: () => [...queryKeys.auth.all(), 'config'] as const,
    session: () => [...queryKeys.auth.all(), 'session'] as const,
    devPersonas: () => [...queryKeys.auth.all(), 'dev-personas'] as const,
  },
  events: {
    all: () => ['events'] as const,
    groups: (filters: EventGroupsFilterKey = {}) =>
      [...queryKeys.events.all(), 'groups', filters] as const,
  },
  rules: {
    all: () => ['rules'] as const,
    list: () => [...queryKeys.rules.all(), 'list'] as const,
    destinations: () => [...queryKeys.rules.all(), 'destinations'] as const,
    dispatches: (limit = 50) => [...queryKeys.rules.all(), 'dispatches', { limit }] as const,
  },
  admin: {
    all: () => ['admin'] as const,
    sources: () => [...queryKeys.admin.all(), 'sources'] as const,
    topics: () => [...queryKeys.admin.all(), 'topics'] as const,
    channels: () => [...queryKeys.admin.all(), 'channels'] as const,
    members: () => [...queryKeys.admin.all(), 'members'] as const,
    serviceKeys: () => [...queryKeys.admin.all(), 'service-keys'] as const,
    outbox: () => [...queryKeys.admin.all(), 'outbox'] as const,
    stats: (scope: AdminStatsScope = 'workspace') =>
      [...queryKeys.admin.all(), 'stats', { scope }] as const,
    auditLogs: (limit = 100) => [...queryKeys.admin.all(), 'audit-logs', { limit }] as const,
  },
} as const;
