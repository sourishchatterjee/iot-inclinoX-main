import { and, desc, gte, lte, sql } from 'drizzle-orm';
import { db, drizzlePool } from '../config/drizzle.js';
import { sensorReadings } from '../db/schema.js';

/**
 * Dedicated TimescaleDB Service (powered by Drizzle ORM)
 * Manages TimescaleDB hypertables and time-series storage/queries for device & sensor telemetry.
 */
export async function initTimescaleHypertables() {
  try {
    await drizzlePool.query(`
      CREATE TABLE IF NOT EXISTS "sensor_readings" (
        "id" BIGSERIAL,
        "deviceId" VARCHAR(255) NOT NULL,
        "instrumentId" VARCHAR(255) NOT NULL,
        "channelCode" VARCHAR(255),
        "sensorType" VARCHAR(255),
        "value" DOUBLE PRECISION,
        "rawValue" DOUBLE PRECISION,
        "unit" VARCHAR(64),
        "rawUnit" VARCHAR(64),
        "temperature" DOUBLE PRECISION,
        "batteryVoltage" DOUBLE PRECISION,
        "csq" INTEGER,
        "alarmActive" BOOLEAN DEFAULT false,
        "rawPayload" JSONB,
        "timestamp" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY ("deviceId", "instrumentId", "timestamp")
      );
    `);

    await drizzlePool.query(`
      CREATE INDEX IF NOT EXISTS "idx_sensor_readings_inst_ts"
      ON "sensor_readings" ("instrumentId", "timestamp" DESC);
    `);

    try {
      await drizzlePool.query('CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;');
      await drizzlePool.query(`
        SELECT create_hypertable('sensor_readings', 'timestamp', if_not_exists => TRUE, migrate_data => TRUE);
      `);
      try {
        await drizzlePool.query(`
          SELECT create_hypertable('telemetry_records', 'timestamp', if_not_exists => TRUE, migrate_data => TRUE);
        `);
      } catch (_) {
        // Ignore if existing PK on telemetry_records does not include timestamp
      }
      console.log('✅ TimescaleDB hypertables verified (telemetry_records, sensor_readings).');
    } catch (tsErr) {
      console.log('ℹ️ TimescaleDB extension not active (using standard PostgreSQL tables):', tsErr.message);
    }
  } catch (err) {
    console.warn('⚠️ TimescaleDB initialization notice:', err.message);
  }
}

/**
 * Persist a sensor reading into the TimescaleDB sensor_readings hypertable using Drizzle ORM.
 */
export async function saveSensorReadingToTimescale(sensorRecord) {
  if (!sensorRecord?.deviceId || !sensorRecord?.instrumentId) return false;
  try {
    const row = {
      deviceId: String(sensorRecord.deviceId),
      instrumentId: String(sensorRecord.instrumentId),
      channelCode: sensorRecord.channelCode ?? null,
      sensorType: sensorRecord.sensorType ?? null,
      value: sensorRecord.value ?? null,
      rawValue: sensorRecord.rawValue ?? null,
      unit: sensorRecord.unit ?? null,
      rawUnit: sensorRecord.rawUnit ?? null,
      temperature: sensorRecord.temperature ?? null,
      batteryVoltage: sensorRecord.batteryVoltage ?? null,
      csq: sensorRecord.csq ?? null,
      alarmActive: Boolean(sensorRecord.alarmActive),
      rawPayload: sensorRecord.rawPayload || {},
      timestamp: sensorRecord.timestamp ? new Date(sensorRecord.timestamp) : new Date(),
    };

    await db
      .insert(sensorReadings)
      .values(row)
      .onConflictDoUpdate({
        target: [sensorReadings.deviceId, sensorReadings.instrumentId, sensorReadings.timestamp],
        set: {
          value: row.value,
          rawValue: row.rawValue,
          unit: row.unit,
          rawUnit: row.rawUnit,
          temperature: row.temperature,
          batteryVoltage: row.batteryVoltage,
          csq: row.csq,
          alarmActive: row.alarmActive,
          rawPayload: row.rawPayload,
        },
      });
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Query sensor readings from the TimescaleDB sensor_readings hypertable using Drizzle ORM.
 */
export async function querySensorReadingsFromTimescale(instrumentId, startDate = null, stopDate = null, maxRows = 1000) {
  const limitVal = Math.max(1, Math.min(5000, parseInt(maxRows, 10) || 1000));
  const conditions = [sql`LOWER(${sensorReadings.instrumentId}) = LOWER(${instrumentId})`];

  if (startDate instanceof Date && !isNaN(startDate.getTime())) {
    conditions.push(gte(sensorReadings.timestamp, startDate));
  }
  if (stopDate instanceof Date && !isNaN(stopDate.getTime())) {
    conditions.push(lte(sensorReadings.timestamp, stopDate));
  }

  const rows = await db
    .select()
    .from(sensorReadings)
    .where(and(...conditions))
    .orderBy(desc(sensorReadings.timestamp))
    .limit(limitVal);

  return Array.isArray(rows) ? rows.reverse() : [];
}
