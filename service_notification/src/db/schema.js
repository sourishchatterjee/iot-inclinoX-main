import {
  pgTable,
  bigserial,
  integer,
  varchar,
  text,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
} from 'drizzle-orm/pg-core';

export const alerts = pgTable('alerts', {
  id: bigserial('id', { mode: 'number' }),
  alertId: varchar('alertId', { length: 128 }).notNull(),
  eventType: varchar('eventType', { length: 64 }).default('ALERT_GENERATED'),
  deviceId: varchar('deviceId', { length: 255 }).notNull(),
  groupKey: varchar('groupKey', { length: 255 }),
  groupSize: integer('groupSize').default(1),
  severity: varchar('severity', { length: 32 }).notNull(),
  priority: varchar('priority', { length: 16 }).default('P3'),
  state: varchar('state', { length: 32 }).notNull().default('OPEN'),
  riskScore: doublePrecision('riskScore').default(0),
  title: varchar('title', { length: 255 }).notNull(),
  message: text('message'),
  recommendedAction: text('recommendedAction'),
  evidence: jsonb('evidence'),
  escalated: boolean('escalated').default(false),
  deduplicated: boolean('deduplicated').default(false),
  acknowledgedBy: varchar('acknowledgedBy', { length: 128 }),
  acknowledgedAt: timestamp('acknowledgedAt', { withTimezone: true }),
  resolvedAt: timestamp('resolvedAt', { withTimezone: true }),
  auditHistory: jsonb('auditHistory'),
  steps: jsonb('steps'),
  timestamp: timestamp('timestamp', { withTimezone: true }).notNull().defaultNow(),
});

export const notificationLogs = pgTable('notification_logs', {
  id: bigserial('id', { mode: 'number' }),
  alertId: varchar('alertId', { length: 128 }).notNull(),
  deviceId: varchar('deviceId', { length: 255 }).notNull(),
  channel: varchar('channel', { length: 32 }).notNull(), // email | sms
  recipient: varchar('recipient', { length: 255 }),
  severity: varchar('severity', { length: 32 }),
  priority: varchar('priority', { length: 16 }),
  title: varchar('title', { length: 255 }),
  message: text('message'),
  status: varchar('status', { length: 32 }).notNull().default('QUEUED'), // QUEUED | SENT | SKIPPED | FAILED
  providerResponse: jsonb('providerResponse'),
  errorMessage: text('errorMessage'),
  timestamp: timestamp('timestamp', { withTimezone: true }).notNull().defaultNow(),
});

