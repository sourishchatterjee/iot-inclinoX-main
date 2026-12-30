import { and, asc, desc, gte, lte, sql } from 'drizzle-orm';
import { db } from '../../config/drizzle.js';
import { devices, instruments, sensorReadings, telemetryRecords } from '../../db/schema.js';

/**
 * Telemetry Model (Drizzle ORM)
 * Encapsulates all database queries for device and time-series telemetry records.
 */
export async function findDeviceByIdCaseInsensitive(deviceId) {
  const clean = String(deviceId || '').trim();
  if (!clean) return null;
  const rows = await db
    .select()
    .from(devices)
    .where(
      sql`LOWER(${devices.deviceCode}) = LOWER(${clean}) OR LOWER(CAST(${devices.id} AS TEXT)) = LOWER(${clean})`
    )
    .limit(1);
  return rows[0] || null;
}

export async function findLatestTelemetryRecord(deviceId) {
  const dev = await findDeviceByIdCaseInsensitive(deviceId);
  const resolvedId = dev?.deviceCode || String(deviceId || '').trim();
  const rows = await db
    .select()
    .from(telemetryRecords)
    .where(sql`LOWER(${telemetryRecords.deviceId}) = LOWER(${resolvedId})`)
    .orderBy(desc(telemetryRecords.timestamp))
    .limit(1);
  return rows[0] || null;
}

export async function findTelemetryHistory(deviceId, startDate = null, stopDate = null, limit = 2000) {
  const dev = await findDeviceByIdCaseInsensitive(deviceId);
  const resolvedId = dev?.deviceCode || String(deviceId || '').trim();
  const conditions = [sql`LOWER(${telemetryRecords.deviceId}) = LOWER(${resolvedId})`];
  if (startDate instanceof Date && !isNaN(startDate.getTime())) {
    conditions.push(gte(telemetryRecords.timestamp, startDate));
  }
  if (stopDate instanceof Date && !isNaN(stopDate.getTime())) {
    conditions.push(lte(telemetryRecords.timestamp, stopDate));
  }

  const rows = await db
    .select()
    .from(telemetryRecords)
    .where(and(...conditions))
    .orderBy(desc(telemetryRecords.timestamp))
    .limit(limit);

  return rows;
}

export async function findInstrumentByIdCaseInsensitive(instrumentId) {
  const clean = String(instrumentId || '').trim();
  if (!clean) return null;
  const rows = await db
    .select()
    .from(instruments)
    .where(
      sql`LOWER(${instruments.instrumentCode}) = LOWER(${clean}) OR LOWER(CAST(${instruments.id} AS TEXT)) = LOWER(${clean})`
    )
    .limit(1);
  return rows[0] || null;
}

export async function findLatestSensorReading(instrumentId) {
  const inst = await findInstrumentByIdCaseInsensitive(instrumentId);
  const resolvedId = inst?.instrumentCode || String(instrumentId || '').trim();
  const rows = await db
    .select()
    .from(sensorReadings)
    .where(sql`LOWER(${sensorReadings.instrumentId}) = LOWER(${resolvedId})`)
    .orderBy(desc(sensorReadings.timestamp))
    .limit(1);
  return rows[0] || null;
}

export async function findSensorReadingsHistory(instrumentId, startDate = null, stopDate = null, limit = 1000) {
  const limitVal = Math.max(1, Math.min(5000, parseInt(limit, 10) || 1000));
  const inst = await findInstrumentByIdCaseInsensitive(instrumentId);
  const resolvedId = inst?.instrumentCode || String(instrumentId || '').trim();
  const conditions = [sql`LOWER(${sensorReadings.instrumentId}) = LOWER(${resolvedId})`];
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

