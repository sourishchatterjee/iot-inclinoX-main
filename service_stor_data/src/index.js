import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { connect, StringCodec } from 'nats';
import { eq, sql } from 'drizzle-orm';
import { db, pool } from './db.js';
import { devices, telemetryRecords, rawTelemetryData, sensorReadings } from './schema.js';
import {
  initValkey,
  getDeviceMetadataFromValkey,
  getSensorMetadataFromValkey,
  getGatewayChannelsFromValkey,
  closeValkey,
} from './valkey.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const sc = StringCodec();

const NATS_URL = process.env.NATS_URL || 'nats://localhost:4222';
const NATS_SUBJECT = process.env.NATS_SUBJECT || 'stor_data';

const parseNum = (v) => {
  if (v === null || v === undefined || v === '' || v === '--') return null;
  const n = typeof v === 'number' ? v : parseFloat(v);
  return !Number.isNaN(n) ? n : null;
};

const parseIntSafe = (v) => {
  if (v === null || v === undefined || v === '' || v === '--') return null;
  const n = parseInt(v, 10);
  return !Number.isNaN(n) ? n : null;
};

const nonEmpty = (obj) => {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  return Object.keys(obj).length > 0 ? obj : null;
};

const NON_VALUE_KEYS = new Set([
  'id', 'deviceId', 'device_id', 'devID', 'instrumentId', 'sensorId', 'channelCode', 'channel',
  'sensorType', 'instrumentType', 'parameterName', 'unit', 'rawUnit', 'engineeringUnit',
  'timestamp', 'time', 'receivedAt', 'schemaVersion', 'sampleUptimeMs', 'alarmActive',
  'batteryVoltage', 'battery', 'csq', 'signalStrength', 'temperature', 'temp',
  'latitude', 'longitude', 'elevation', 'protocol', 'ingestProtocol', 'source',
]);

function extractDynamicSensorValue(packet) {
  if (!packet || typeof packet !== 'object') return null;
  const direct = parseNum(packet.value ?? packet.reading ?? packet.displacement?.totalDisplacement_mm ?? packet.tilt?.tilt);
  if (direct !== null) return direct;
  if (packet.parameterName && packet[packet.parameterName] !== undefined) {
    const named = parseNum(packet[packet.parameterName]);
    if (named !== null) return named;
  }
  for (const [k, v] of Object.entries(packet)) {
    if (NON_VALUE_KEYS.has(k)) continue;
    const num = parseNum(v);
    if (num !== null) return num;
  }
  return null;
}

function extractNestedSensors(rawPayload) {
  if (!rawPayload || typeof rawPayload !== 'object') return [];
  const list = [];

  for (const arrKey of ['sensors', 'sensorPackets', 'sensorData', 'readings', 'measurements']) {
    if (Array.isArray(rawPayload[arrKey])) {
      rawPayload[arrKey].forEach((s) => s && typeof s === 'object' && list.push(s));
      break;
    }
  }

  if (Array.isArray(rawPayload.channels)) {
    rawPayload.channels.forEach((ch) => ch && typeof ch === 'object' && list.push(ch));
  } else if (rawPayload.channels && typeof rawPayload.channels === 'object') {
    Object.entries(rawPayload.channels).forEach(([chKey, val]) => {
      if (val && typeof val === 'object') {
        list.push({ channelCode: chKey, ...val });
      } else {
        const num = parseNum(val);
        if (num !== null) list.push({ channelCode: chKey, value: num });
      }
    });
  }

  return list;
}

async function initTimescaleTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS "telemetry_records" (
      "id" BIGSERIAL,
      "deviceId" VARCHAR(255) NOT NULL,
      "schemaVersion" INTEGER DEFAULT 2,
      "sampleUptimeMs" BIGINT,
      "timestamp" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "xTilt" DOUBLE PRECISION DEFAULT 0.0,
      "yTilt" DOUBLE PRECISION DEFAULT 0.0,
      "zTilt" DOUBLE PRECISION DEFAULT 0.0,
      "yaw" DOUBLE PRECISION DEFAULT 0.0,
      "resultantTilt" DOUBLE PRECISION DEFAULT 0.0,
      "xDisplacement" DOUBLE PRECISION DEFAULT 0.0,
      "yDisplacement" DOUBLE PRECISION DEFAULT 0.0,
      "zDisplacement" DOUBLE PRECISION DEFAULT 0.0,
      "totalDisplacement" DOUBLE PRECISION DEFAULT 0.0,
      "temperature" DOUBLE PRECISION,
      "batteryVoltage" DOUBLE PRECISION,
      "csq" INTEGER,
      "motionClassification" VARCHAR(255) DEFAULT 'STABLE',
      "alarmActive" BOOLEAN DEFAULT false,
      "tilt" JSONB,
      "displacement" JSONB,
      "environment" JSONB,
      "power" JSONB,
      "network" JSONB,
      "rawPayload" JSONB
    );
  `);

  await pool.query(`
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

  await pool.query(`
    CREATE INDEX IF NOT EXISTS "idx_sensor_readings_inst_ts"
    ON "sensor_readings" ("instrumentId", "timestamp" DESC);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS "raw_telemetry_data" (
      "id" BIGSERIAL,
      "deviceId" VARCHAR(255) NOT NULL,
      "ingestProtocol" VARCHAR(64),
      "sensorCategory" VARCHAR(128),
      "qualityScore" DOUBLE PRECISION,
      "severity" VARCHAR(32),
      "rawPayload" JSONB NOT NULL,
      "normalizedMeta" JSONB,
      "receivedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "timestamp" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY ("deviceId", "timestamp")
    );
  `);

  try {
    await pool.query('CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;');
    await pool.query(`SELECT create_hypertable('sensor_readings', 'timestamp', if_not_exists => TRUE, migrate_data => TRUE);`);
    await pool.query(`SELECT create_hypertable('raw_telemetry_data', 'timestamp', if_not_exists => TRUE, migrate_data => TRUE);`);
    try {
      await pool.query(`SELECT create_hypertable('telemetry_records', 'timestamp', if_not_exists => TRUE, migrate_data => TRUE);`);
    } catch (_) {}
    console.log('✅ [stor_data] TimescaleDB hypertables verified (telemetry_records, sensor_readings, raw_telemetry_data).');
  } catch (err) {
    console.log('ℹ️ [stor_data] TimescaleDB extension notice:', err.message);
  }
}

async function syncInstrumentSnapshot(instId, fields) {
  await pool.query(`
    UPDATE "instruments"
    SET
      "lastValue" = COALESCE($2, "lastValue"),
      "lastRawValue" = COALESCE($3, "lastRawValue"),
      "lastUnit" = COALESCE($4, "lastUnit"),
      "lastRawUnit" = COALESCE($5, "lastRawUnit"),
      "lastReadingAt" = $6,
      "alarmActive" = $7,
      "latestTelemetry" = $8,
      "updatedAt" = NOW()
    WHERE LOWER("instrumentCode") = LOWER($1) OR LOWER(CAST("id" AS TEXT)) = LOWER($1);
  `, [
    instId,
    fields.value,
    fields.rawValue,
    fields.unit,
    fields.rawUnit,
    fields.timestamp,
    fields.alarmActive,
    fields.latestTelemetry,
  ]).catch(() => {});
}

function parsePct(val, isBattery = false) {
  if (val === null || val === undefined || val === '' || val === '--') return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.includes('%')) {
      const p = parseFloat(trimmed);
      return Number.isFinite(p) ? Math.min(100, Math.max(0, Math.round(p * 10) / 10)) : null;
    }
    if (!isBattery && /dbm/i.test(trimmed)) {
      const dbm = parseFloat(trimmed);
      if (Number.isFinite(dbm)) {
        const pct = ((dbm - (-113)) / ((-51) - (-113))) * 100;
        return Math.min(100, Math.max(0, Math.round(pct * 10) / 10));
      }
    }
  }
  const n = typeof val === 'number' ? val : parseFloat(val);
  if (!Number.isFinite(n)) return null;
  if (!isBattery && n === 99) return null;
  if (!isBattery && n < 0) {
    const pct = ((n - (-113)) / ((-51) - (-113))) * 100;
    return Math.min(100, Math.max(0, Math.round(pct * 10) / 10));
  }
  return Math.min(100, Math.max(0, Math.round(n * 10) / 10));
}

function firstStr(...vals) {
  for (const v of vals) {
    if (v !== undefined && v !== null) {
      const s = String(v).trim();
      if (s !== '' && s !== 'null' && s !== 'undefined') return s;
    }
  }
  return null;
}

async function storeTelemetryToTimescale(payload, subjectDeviceId = null) {
  let deviceId = payload.deviceId || payload.device_id || payload.devID || subjectDeviceId || null;
  const topInstId = payload.instrumentId || payload.sensorId || null;

  // Read device, gateway channel, and sensor metadata from Valkey/Redis (no DB metadata queries)
  let devMeta = deviceId ? await getDeviceMetadataFromValkey(deviceId) : null;
  let topSensorMeta = topInstId ? await getSensorMetadataFromValkey(topInstId) : null;
  if (!deviceId && topSensorMeta) {
    deviceId = topSensorMeta.associatedDeviceId || topSensorMeta.deviceId || topSensorMeta.dataloggerId || null;
    if (deviceId) devMeta = await getDeviceMetadataFromValkey(deviceId);
  }
  if (!deviceId) return;

  // Resolve canonical device row in Postgres (handles both string devices.id like ABCDEF0004 and integer id + deviceCode like ABCDEF00021)
  const devLookup = await pool.query(
    `SELECT "id", "deviceCode", "siteId", "structureType" FROM "devices" WHERE LOWER("deviceCode") = LOWER($1) OR LOWER(CAST("id" AS TEXT)) = LOWER($1) LIMIT 1`,
    [String(deviceId).trim()]
  ).catch(() => ({ rows: [] }));
  const dbDeviceRow = devLookup.rows[0] || null;
  const canonicalCode = String(dbDeviceRow?.deviceCode || deviceId).trim();
  const dbDevicePk = dbDeviceRow ? dbDeviceRow.id : null;
  const recordDeviceId = dbDevicePk !== null && typeof dbDevicePk === 'string'
    ? dbDevicePk
    : canonicalCode;

  const gatewayChannels = await getGatewayChannelsFromValkey(canonicalCode);

  const angleDelta = payload.angleDelta || {};
  const tilt = payload.tilt || {};
  const disp = payload.displacement || {};
  const env = payload.environment || {};
  const power = payload.power || {};
  const network = payload.network || {};
  const rockfallAlarm = payload.rockfallAlarm || {};
  const motionEvent = payload.motionEvent || {};
  const rawSrc = (payload.rawPayload && typeof payload.rawPayload === 'object') ? payload.rawPayload : {};

  const xTilt = parseNum(payload.xTilt ?? payload.roll ?? angleDelta.x ?? tilt.roll ?? tilt.x ?? rawSrc.tilt?.roll ?? rawSrc.roll);
  const yTilt = parseNum(payload.yTilt ?? payload.pitch ?? angleDelta.y ?? tilt.pitch ?? tilt.y ?? rawSrc.tilt?.pitch ?? rawSrc.pitch);
  const zTilt = parseNum(payload.zTilt ?? payload.yaw ?? angleDelta.z ?? tilt.yaw ?? tilt.z ?? rawSrc.tilt?.yaw ?? rawSrc.yaw);
  const yaw = parseNum(payload.yaw ?? tilt.yaw ?? zTilt);
  const hasTiltInPayload = xTilt !== null || yTilt !== null || zTilt !== null || Object.keys(tilt).length > 0;
  const resultantTilt = hasTiltInPayload
    ? (parseNum(tilt.tilt ?? payload.resultantTilt) ?? (xTilt !== null && yTilt !== null ? Math.sqrt(xTilt * xTilt + yTilt * yTilt) : null))
    : null;

  const xDisp = parseNum(disp.xDisplacement_mm ?? payload.xDisplacement ?? payload.xDisp ?? rawSrc.displacement?.xDisplacement_mm);
  const yDisp = parseNum(disp.yDisplacement_mm ?? payload.yDisplacement ?? payload.yDisp ?? rawSrc.displacement?.yDisplacement_mm);
  const zDisp = parseNum(disp.zDisplacement_mm ?? payload.zDisplacement ?? payload.zDisp ?? rawSrc.displacement?.zDisplacement_mm);
  const hasDispInPayload = xDisp !== null || yDisp !== null || zDisp !== null || Object.keys(disp).length > 0;
  const totalDisp = hasDispInPayload
    ? (parseNum(disp.totalDisplacement_mm ?? payload.totalDisplacement ?? payload.totalDisp) ??
        (xDisp !== null && yDisp !== null ? Math.sqrt(xDisp * xDisp + yDisp * yDisp + (zDisp || 0) * (zDisp || 0)) : null))
    : null;

  const nestedSensors = extractNestedSensors(payload);
  let temperature = parseNum(env.temperature_c ?? env.temperature ?? payload.temperature ?? payload.temp ?? rawSrc.environment?.temperature ?? rawSrc.temperature);
  if (temperature === null && nestedSensors.length > 0) {
    const temps = nestedSensors.map((s) => parseNum(s.temperature)).filter((t) => t !== null);
    if (temps.length > 0) {
      temperature = Math.round((temps.reduce((a, b) => a + b, 0) / temps.length) * 10) / 10;
    }
  }

  const batteryVoltage = parseNum(power.batteryVoltage ?? payload.batteryVoltage ?? rawSrc.power?.batteryVoltage ?? rawSrc.batteryVoltage);
  let batteryPercentage = parsePct(
    payload.batteryPercentage ?? payload.battery_percentage ?? payload.batteryPercent ??
    power.batteryPercentage ?? power.percentage ?? payload.battery ?? power.battery ??
    rawSrc.batteryPercentage ?? rawSrc.battery_percentage ?? rawSrc.battery ?? rawSrc.power?.batteryPercentage,
    true
  );
  if (batteryPercentage === null && batteryVoltage !== null) {
    batteryPercentage = Math.min(100, Math.max(0, Math.round((batteryVoltage / 13.0) * 1000) / 10));
  }

  const csq = parseIntSafe(network.csq ?? payload.csq ?? rawSrc.network?.csq ?? rawSrc.csq);
  let towerPercentage = parsePct(
    payload.towerPercentage ?? payload.tower_percentage ?? payload.towerPercent ?? payload.tower ??
    payload.signalPercentage ?? payload.signal_percentage ?? payload.signalPercent ?? payload.signalStrength ?? payload.signal ??
    network.towerPercentage ?? network.tower_percentage ?? network.tower ??
    network.signalPercentage ?? network.signalStrength ?? network.percentage ??
    rawSrc.towerPercentage ?? rawSrc.tower_percentage ?? rawSrc.tower ?? rawSrc.signalPercentage ?? rawSrc.signalStrength,
    false
  );
  if (towerPercentage === null && csq !== null && csq !== 99) {
    towerPercentage = Math.min(100, Math.max(0, Math.round((csq / 31.0) * 1000) / 10));
  }

  const siteIdVal = firstStr(payload.site_id, payload.siteId, payload.Site_ID, rawSrc.site_id, rawSrc.siteId, rawSrc.Site_ID);
  const siteNameVal = firstStr(payload.Site_NAME, payload.siteName, payload.site_name, rawSrc.Site_NAME, rawSrc.siteName, rawSrc.site_name);
  const siteTypeVal = firstStr(payload.Site_TYPE, payload.siteType, payload.site_type, rawSrc.Site_TYPE, rawSrc.siteType, rawSrc.site_type);

  const sampleUptimeMs = parseIntSafe(payload.sampleUptimeMs ?? rawSrc.sampleUptimeMs);
  const alarmActive = Boolean(rockfallAlarm.active ?? payload.alarmActive ?? false);
  const motionClassification = motionEvent.classification || payload.motionClassification || 'STABLE';

  let parsedTs = new Date();
  if (payload.timestamp !== undefined && payload.timestamp !== null && payload.timestamp !== '') {
    if (typeof payload.timestamp === 'number' || /^\d+$/.test(String(payload.timestamp).trim())) {
      const n = Number(payload.timestamp);
      parsedTs = new Date(n < 1e12 ? n * 1000 : n);
    } else {
      parsedTs = new Date(payload.timestamp);
    }
  }
  const safeTs = !Number.isNaN(parsedTs.getTime()) ? parsedTs : new Date();

  const mergedRawPayload = {
    ...rawSrc,
    ...(payload.rawPayload && typeof payload.rawPayload === 'object' ? payload.rawPayload : payload),
    ...(siteIdVal ? { siteId: siteIdVal, site_id: siteIdVal } : {}),
    ...(siteNameVal ? { siteName: siteNameVal, Site_NAME: siteNameVal } : {}),
    ...(siteTypeVal ? { siteType: siteTypeVal, Site_TYPE: siteTypeVal } : {}),
    ...(batteryPercentage !== null ? { batteryPercentage } : {}),
    ...(towerPercentage !== null ? { towerPercentage } : {}),
    ...(sampleUptimeMs !== null ? { sampleUptimeMs } : {}),
    ...(nestedSensors.length > 0 ? { sensors: nestedSensors } : {}),
  };

  // Optional validated siteId lookup so we never fail DB constraints
  let matchedSiteId = null;
  if (siteIdVal) {
    const siteRes = await pool.query(
      `SELECT "id", "siteId" FROM "sites" WHERE LOWER("siteId") = LOWER($1) OR LOWER(CAST("id" AS TEXT)) = LOWER($1) LIMIT 1`,
      [siteIdVal]
    ).catch(() => ({ rows: [] }));
    if (siteRes.rows[0]) {
      matchedSiteId = siteRes.rows[0].siteId || String(siteRes.rows[0].id);
    }
  }

  // 1. Update latest device status, battery %, tower %, temperature, site metadata & lastSeen
  const batteryStr = batteryPercentage !== null ? `${Math.round(batteryPercentage)}%` : null;
  const signalStr = towerPercentage !== null ? `${Math.round(towerPercentage)}%` : null;
  await pool.query(`
    UPDATE "devices"
    SET
      "status" = 'ONLINE',
      "alarmActive" = $2,
      "motionClassification" = $3,
      "lastSeen" = $4,
      "battery" = COALESCE($5, "battery"),
      "signalStrength" = COALESCE($6, "signalStrength"),
      "temperature" = COALESCE($7, "temperature"),
      "structureType" = COALESCE($8, "structureType"),
      "siteId" = COALESCE($9, "siteId"),
      "updatedAt" = NOW()
    WHERE LOWER("deviceCode") = LOWER($1) OR LOWER(CAST("id" AS TEXT)) = LOWER($1);
  `, [
    canonicalCode,
    alarmActive,
    motionClassification,
    safeTs,
    batteryStr,
    signalStr,
    temperature,
    siteTypeVal,
    matchedSiteId,
  ]).catch((err) => {
    console.warn(`⚠️ [stor_data] device update notice (${canonicalCode}):`, err.message);
  });

  // 2. Insert dynamic device reading into telemetry_records (Drizzle ORM)
  const powerJson = nonEmpty({
    ...power,
    ...(batteryVoltage !== null ? { batteryVoltage } : {}),
    ...(batteryPercentage !== null ? { batteryPercentage } : {}),
  });
  const networkJson = nonEmpty({
    ...network,
    ...(csq !== null ? { csq } : {}),
    ...(towerPercentage !== null ? { towerPercentage } : {}),
  });
  const envJson = nonEmpty({
    ...env,
    ...(temperature !== null ? { temperature } : {}),
  });

  await db
    .insert(telemetryRecords)
    .values({
      deviceId: recordDeviceId,
      schemaVersion: parseIntSafe(payload.schemaVersion) ?? 2,
      sampleUptimeMs,
      timestamp: safeTs,
      xTilt: hasTiltInPayload ? xTilt : null,
      yTilt: hasTiltInPayload ? yTilt : null,
      zTilt: hasTiltInPayload ? zTilt : null,
      yaw: hasTiltInPayload ? yaw : null,
      resultantTilt: hasTiltInPayload ? resultantTilt : null,
      xDisplacement: hasDispInPayload ? xDisp : null,
      yDisplacement: hasDispInPayload ? yDisp : null,
      zDisplacement: hasDispInPayload ? zDisp : null,
      totalDisplacement: hasDispInPayload ? totalDisp : null,
      temperature,
      batteryVoltage,
      csq,
      tilt: nonEmpty(tilt),
      displacement: nonEmpty(disp),
      environment: envJson,
      power: powerJson,
      network: networkJson,
      motionClassification,
      alarmActive,
      rawPayload: mergedRawPayload,
    })
    .onConflictDoUpdate({
      target: [telemetryRecords.deviceId, telemetryRecords.timestamp],
      set: {
        sampleUptimeMs,
        temperature,
        batteryVoltage,
        csq,
        power: powerJson,
        network: networkJson,
        environment: envJson,
        motionClassification,
        alarmActive,
        rawPayload: mergedRawPayload,
      },
    })
    .catch((err) => {
      console.warn(`⚠️ [stor_data] telemetry_records insert error (${recordDeviceId}):`, err.message);
    });

  // 2b. Store original raw data + normalization metadata in raw_telemetry_data hypertable (Drizzle ORM)
  const rawOnly = mergedRawPayload;
  const normMeta = payload.normalized && typeof payload.normalized === 'object' ? payload.normalized : null;
  const sensorCategory = payload.sensorCategory || normMeta?.instrumentCategory || devMeta?.sensorType || null;
  const rawRow = {
    deviceId: canonicalCode,
    ingestProtocol: payload.ingestProtocol || null,
    sensorCategory,
    qualityScore: parseNum(normMeta?.qualityScore),
    severity: normMeta?.severity || null,
    rawPayload: rawOnly,
    normalizedMeta: normMeta,
    receivedAt: payload.receivedAt ? new Date(payload.receivedAt) : safeTs,
    timestamp: safeTs,
  };
  await db
    .insert(rawTelemetryData)
    .values(rawRow)
    .onConflictDoUpdate({
      target: [rawTelemetryData.deviceId, rawTelemetryData.timestamp],
      set: {
        ingestProtocol: rawRow.ingestProtocol,
        sensorCategory: rawRow.sensorCategory,
        qualityScore: rawRow.qualityScore,
        severity: rawRow.severity,
        rawPayload: rawRow.rawPayload,
        normalizedMeta: rawRow.normalizedMeta,
      },
    })
    .catch(() => {});

  // 3. Insert sensor readings into sensor_readings hypertable (Drizzle ORM + Valkey sensor metadata)
  for (const sPacket of nestedSensors) {
    let instId = sPacket.instrumentId || sPacket.sensorId || sPacket.id || null;
    const pktChannel = sPacket.channelCode || sPacket.channel || null;
    if (!instId && pktChannel && gatewayChannels.length > 0) {
      const matchedCh = gatewayChannels.find((c) => String(c.channelCode).toUpperCase() === String(pktChannel).toUpperCase());
      if (matchedCh?.instrumentId) instId = matchedCh.instrumentId;
    }
    if (!instId && pktChannel) {
      const chRes = await pool.query(
        `SELECT "instrumentId" FROM "datalogger_channels" WHERE LOWER("dataloggerDeviceId") = LOWER($1) AND LOWER("channelCode") = LOWER($2) LIMIT 1`,
        [canonicalCode, String(pktChannel).trim()]
      ).catch(() => ({ rows: [] }));
      instId = chRes.rows[0]?.instrumentId || null;
    }
    if (!instId) continue;

    const cleanInstId = String(instId).trim();
    const sMeta = await getSensorMetadataFromValkey(cleanInstId);
    const valNum = extractDynamicSensorValue(sPacket);
    const rawValNum = parseNum(sPacket.rawValue ?? sPacket.raw ?? valNum);
    const sTemp = parseNum(sPacket.temperature) ?? temperature;
    const sAlarm = sPacket.alarmActive !== undefined ? Boolean(sPacket.alarmActive) : alarmActive;

    const sensorRow = {
      deviceId: canonicalCode,
      instrumentId: cleanInstId,
      channelCode: pktChannel || null,
      sensorType: sPacket.sensorType || sPacket.instrumentType || sMeta?.instrumentType || sMeta?.sensorType || null,
      value: valNum,
      rawValue: rawValNum,
      unit: sPacket.unit || sPacket.engineeringUnit || sMeta?.lastUnit || sMeta?.calibration?.engineeringUnit || null,
      rawUnit: sPacket.rawUnit || sMeta?.lastRawUnit || sMeta?.calibration?.rawUnit || null,
      temperature: sTemp,
      batteryVoltage,
      csq,
      alarmActive: sAlarm,
      rawPayload: {
        ...sPacket,
        ...(batteryPercentage !== null ? { batteryPercentage } : {}),
        ...(towerPercentage !== null ? { towerPercentage } : {}),
      },
      timestamp: safeTs,
    };
    await db
      .insert(sensorReadings)
      .values(sensorRow)
      .onConflictDoUpdate({
        target: [sensorReadings.deviceId, sensorReadings.instrumentId, sensorReadings.timestamp],
        set: {
          channelCode: sensorRow.channelCode,
          sensorType: sensorRow.sensorType,
          value: sensorRow.value,
          rawValue: sensorRow.rawValue,
          unit: sensorRow.unit,
          rawUnit: sensorRow.rawUnit,
          temperature: sensorRow.temperature,
          batteryVoltage: sensorRow.batteryVoltage,
          csq: sensorRow.csq,
          alarmActive: sensorRow.alarmActive,
          rawPayload: sensorRow.rawPayload,
        },
      })
      .catch((err) => {
        console.warn(`⚠️ [stor_data] sensor_readings insert error (${cleanInstId}):`, err.message);
      });

    await syncInstrumentSnapshot(cleanInstId, {
      value: valNum,
      rawValue: rawValNum,
      unit: sensorRow.unit,
      rawUnit: sensorRow.rawUnit,
      timestamp: safeTs,
      alarmActive: sAlarm,
      latestTelemetry: {
        ...sPacket,
        deviceId: canonicalCode,
        instrumentId: cleanInstId,
        channelCode: sensorRow.channelCode,
        value: valNum,
        rawValue: rawValNum,
        unit: sensorRow.unit,
        rawUnit: sensorRow.rawUnit,
        temperature: sTemp,
        batteryVoltage,
        batteryPercentage,
        csq,
        towerPercentage,
        ...(siteIdVal ? { siteId: siteIdVal } : {}),
        ...(siteNameVal ? { siteName: siteNameVal } : {}),
        ...(siteTypeVal ? { siteType: siteTypeVal } : {}),
        alarmActive: sAlarm,
        timestamp: safeTs.toISOString(),
      },
    });
  }

  if (topInstId && nestedSensors.length === 0) {
    const cleanTopId = String(topInstId).trim();
    const topVal = extractDynamicSensorValue(payload) ?? parseNum(totalDisp ?? resultantTilt);
    const topRawVal = parseNum(payload.rawValue ?? payload.raw ?? topVal);
    const topRow = {
      deviceId: canonicalCode,
      instrumentId: cleanTopId,
      channelCode: payload.channelCode || null,
      sensorType: payload.sensorType || payload.instrumentType || topSensorMeta?.instrumentType || topSensorMeta?.sensorType || null,
      value: topVal,
      rawValue: topRawVal,
      unit: payload.unit || payload.engineeringUnit || topSensorMeta?.lastUnit || topSensorMeta?.calibration?.engineeringUnit || null,
      rawUnit: payload.rawUnit || topSensorMeta?.lastRawUnit || topSensorMeta?.calibration?.rawUnit || null,
      temperature,
      batteryVoltage,
      csq,
      alarmActive,
      rawPayload: mergedRawPayload,
      timestamp: safeTs,
    };
    await db
      .insert(sensorReadings)
      .values(topRow)
      .onConflictDoUpdate({
        target: [sensorReadings.deviceId, sensorReadings.instrumentId, sensorReadings.timestamp],
        set: {
          channelCode: topRow.channelCode,
          sensorType: topRow.sensorType,
          value: topRow.value,
          rawValue: topRow.rawValue,
          unit: topRow.unit,
          rawUnit: topRow.rawUnit,
          temperature: topRow.temperature,
          batteryVoltage: topRow.batteryVoltage,
          csq: topRow.csq,
          alarmActive: topRow.alarmActive,
          rawPayload: topRow.rawPayload,
        },
      });

    await syncInstrumentSnapshot(cleanTopId, {
      value: topVal,
      rawValue: topRawVal,
      unit: topRow.unit,
      rawUnit: topRow.rawUnit,
      timestamp: safeTs,
      alarmActive,
      latestTelemetry: {
        ...mergedRawPayload,
        deviceId: canonicalCode,
        instrumentId: cleanTopId,
        value: topVal,
        rawValue: topRawVal,
        unit: topRow.unit,
        rawUnit: topRow.rawUnit,
        temperature,
        batteryVoltage,
        batteryPercentage,
        csq,
        towerPercentage,
        alarmActive,
        timestamp: safeTs.toISOString(),
      },
    });
  }
}

async function start() {
  await initValkey();
  await initTimescaleTables();

  const nc = await connect({
    servers: NATS_URL,
    name: 'stor_data-timescale-worker',
    reconnect: true,
    maxReconnectAttempts: -1,
    reconnectTimeWait: 3000,
  });

  console.log(`✅ [stor_data] Subscribed to NATS (${NATS_URL}) subjects "${NATS_SUBJECT}" & "${NATS_SUBJECT}.>"`);

  const handleMsg = async (msg) => {
    try {
      const text = sc.decode(msg.data);
      if (!text || !text.trim()) return;
      const payload = JSON.parse(text);
      const parts = String(msg.subject || '').split('.');
      const subjectDeviceId = parts.length > 1 ? parts[1] : null;
      await storeTelemetryToTimescale(payload, subjectDeviceId);
    } catch (err) {
      console.warn(`⚠️ [stor_data] Message error on ${msg.subject}:`, err.message);
    }
  };

  const subExact = nc.subscribe(NATS_SUBJECT);
  const subWild = nc.subscribe(`${NATS_SUBJECT}.>`);

  (async () => {
    for await (const msg of subExact) await handleMsg(msg);
  })();
  (async () => {
    for await (const msg of subWild) await handleMsg(msg);
  })();

  const shutdown = async () => {
    await nc.drain().catch(() => {});
    await closeValkey();
    await pool.end().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('❌ [stor_data] Startup failed:', err.message);
  process.exit(1);
});

