import dotenv from 'dotenv';
import pkg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../db/schema.js';

dotenv.config();

const { Pool } = pkg;

export const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  database: process.env.DB_NAME || 'tiltmeter_db',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  max: parseInt(process.env.DB_POOL_MAX || '15', 10),
  idleTimeoutMillis: 15000,
  connectionTimeoutMillis: 10000,
});

export const db = drizzle(pool, { schema });

export async function initTimescaleAlertTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS "alerts" (
      "id" BIGSERIAL,
      "alertId" VARCHAR(128) NOT NULL,
      "eventType" VARCHAR(64) DEFAULT 'ALERT_GENERATED',
      "deviceId" VARCHAR(255) NOT NULL,
      "groupKey" VARCHAR(255),
      "groupSize" INTEGER DEFAULT 1,
      "severity" VARCHAR(32) NOT NULL,
      "priority" VARCHAR(16) DEFAULT 'P3',
      "state" VARCHAR(32) NOT NULL DEFAULT 'OPEN',
      "riskScore" DOUBLE PRECISION DEFAULT 0,
      "title" VARCHAR(255) NOT NULL,
      "message" TEXT,
      "recommendedAction" TEXT,
      "evidence" JSONB,
      "escalated" BOOLEAN DEFAULT false,
      "deduplicated" BOOLEAN DEFAULT false,
      "acknowledgedBy" VARCHAR(128),
      "acknowledgedAt" TIMESTAMPTZ,
      "resolvedAt" TIMESTAMPTZ,
      "auditHistory" JSONB,
      "steps" JSONB,
      "timestamp" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY ("alertId", "timestamp")
    );
  `);

  await pool.query(`CREATE INDEX IF NOT EXISTS "idx_alerts_device_ts" ON "alerts" ("deviceId", "timestamp" DESC);`);
  await pool.query(`CREATE INDEX IF NOT EXISTS "idx_alerts_state_ts" ON "alerts" ("state", "timestamp" DESC);`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS "notification_logs" (
      "id" BIGSERIAL,
      "alertId" VARCHAR(128) NOT NULL,
      "deviceId" VARCHAR(255) NOT NULL,
      "channel" VARCHAR(32) NOT NULL,
      "recipient" VARCHAR(255),
      "severity" VARCHAR(32),
      "priority" VARCHAR(16),
      "title" VARCHAR(255),
      "message" TEXT,
      "status" VARCHAR(32) NOT NULL DEFAULT 'QUEUED',
      "providerResponse" JSONB,
      "errorMessage" TEXT,
      "timestamp" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY ("id", "timestamp")
    );
  `);

  await pool.query(`CREATE INDEX IF NOT EXISTS "idx_notif_logs_alert_ts" ON "notification_logs" ("alertId", "timestamp" DESC);`);

  try {
    await pool.query('CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;');
    await pool.query(`SELECT create_hypertable('alerts', 'timestamp', if_not_exists => TRUE, migrate_data => TRUE);`);
    await pool.query(`SELECT create_hypertable('notification_logs', 'timestamp', if_not_exists => TRUE, migrate_data => TRUE);`);
    console.log('✅ [service_notification] TimescaleDB hypertables verified (alerts, notification_logs).');
  } catch (err) {
    console.log('ℹ️ [service_notification] TimescaleDB notice:', err.message);
  }
}

