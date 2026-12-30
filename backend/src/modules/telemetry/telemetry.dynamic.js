import { and, asc, desc, gte, lte, sql } from 'drizzle-orm';
import { db } from '../../config/drizzle.js';
import { devices, instruments, sensorReadings, telemetryRecords } from '../../db/schema.js';

const DEVICE_NUMERIC_COLS = [
  'xTilt', 'yTilt', 'zTilt', 'yaw', 'resultantTilt',
  'xDisplacement', 'yDisplacement', 'zDisplacement', 'totalDisplacement',
  'temperature', 'batteryVoltage', 'csq', 'rockfallDeltaPeak',
  'touchVibrationPeak', 'vibrationRMS', 'sampleUptimeMs',
];

const DEVICE_JSON_FIELDS = [
  'tilt', 'displacement', 'acceleration', 'accelerationCurrent',
  'accelerationReference', 'accelerationDelta', 'gyroscope', 'vibration',
  'environment', 'power', 'network', 'rockfallAlarm', 'motionEvent', 'rawPayload',
];

const SENSOR_NUMERIC_COLS = ['value', 'rawValue', 'temperature', 'batteryVoltage', 'csq'];

const IGNORED_JSON_KEYS = new Set([
  'deviceId', 'instrumentId', 'timestamp', 'time', 'source', 'units',
  'schemaVersion', 'protocol', 'instrumentType', 'parameterName', 'unit', 'rawUnit',
]);

export function normalizeIdList(single, multi) {
  const out = [];
  const pushVal = (v) => {
    if (v === undefined || v === null) return;
    if (Array.isArray(v)) {
      v.forEach(pushVal);
      return;
    }
    String(v)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((s) => {
        if (!out.includes(s)) out.push(s);
      });
  };
  pushVal(single);
  pushVal(multi);
  return out;
}

export function parseIntervalMs(interval) {
  if (!interval) return 0;
  const raw = String(interval).trim().toLowerCase();
  if (!raw || raw === 'raw' || raw === 'none' || raw === '0') return 0;
  const match = raw.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|min|h|hr|d)?$/);
  if (!match) return 0;
  const num = parseFloat(match[1]);
  const unit = match[2] || 's';
  if (isNaN(num) || num <= 0) return 0;
  const multipliers = {
    ms: 1,
    s: 1000,
    m: 60 * 1000,
    min: 60 * 1000,
    h: 3600 * 1000,
    hr: 3600 * 1000,
    d: 24 * 3600 * 1000,
  };
  return Math.round(num * (multipliers[unit] || 1000));
}

function toFiniteNumber(v) {
  if (v === null || v === undefined || v === '' || v === '--') return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function flattenNumericObject(obj, target, prefix = '', depth = 0) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || depth > 2) return;
  for (const [k, val] of Object.entries(obj)) {
    if (IGNORED_JSON_KEYS.has(k)) continue;
    if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
      flattenNumericObject(val, target, prefix ? `${prefix}.${k}` : k, depth + 1);
    } else {
      const num = toFiniteNumber(val);
      if (num !== null) {
        const dotKey = prefix ? `${prefix}.${k}` : k;
        if (target[dotKey] === undefined) target[dotKey] = num;
        if (target[k] === undefined) target[k] = num;
      }
    }
  }
}

export function extractDynamicParameters(row, isSensor = false) {
  const params = {};
  if (!row) return params;

  const cols = isSensor ? SENSOR_NUMERIC_COLS : DEVICE_NUMERIC_COLS;
  for (const col of cols) {
    const num = toFiniteNumber(row[col]);
    if (num !== null) params[col] = num;
  }

  if (isSensor) {
    flattenNumericObject(row.rawPayload, params);
  } else {
    for (const jsonCol of DEVICE_JSON_FIELDS) {
      if (row[jsonCol] && typeof row[jsonCol] === 'object') {
        flattenNumericObject(row[jsonCol], params);
      }
    }
  }
  return params;
}

function roundWithPrecision(val, precision = 2) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  const p = Number.isInteger(precision) && precision >= 0 && precision <= 10 ? precision : 2;
  return Number(val.toFixed(p));
}

function parseDateVal(v) {
  if (v === undefined || v === null || v === '') return null;
  const d = typeof v === 'number' ? new Date(v) : (/^\d+$/.test(String(v).trim()) ? new Date(Number(v)) : new Date(v));
  return isNaN(d.getTime()) ? null : d;
}

function resolveParamCaseInsensitive(paramsObj, targetKey) {
  if (!paramsObj || !targetKey) return undefined;
  if (paramsObj[targetKey] !== undefined) return paramsObj[targetKey];
  const lower = targetKey.toLowerCase();
  for (const [k, v] of Object.entries(paramsObj)) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

function applyOperator(stats, operator, precision) {
  const op = String(operator || 'lastDP').trim();
  switch (op.toLowerCase()) {
    case 'min': return roundWithPrecision(stats.min, precision);
    case 'max': return roundWithPrecision(stats.max, precision);
    case 'avg':
    case 'mean': return roundWithPrecision(stats.sum / stats.count, precision);
    case 'sum': return roundWithPrecision(stats.sum, precision);
    case 'count': return stats.count;
    case 'all':
      return {
        min: roundWithPrecision(stats.min, precision),
        max: roundWithPrecision(stats.max, precision),
        avg: roundWithPrecision(stats.sum / stats.count, precision),
        last: roundWithPrecision(stats.last, precision),
        count: stats.count,
      };
    case 'lastdp':
    case 'last':
    default:
      return roundWithPrecision(stats.last, precision);
  }
}

async function resolveDeviceInfo(devId) {
  const clean = String(devId || '').trim();
  if (!clean) return null;
  const rows = await db
    .select({ id: devices.id, deviceCode: devices.deviceCode, organizationId: devices.organizationId })
    .from(devices)
    .where(sql`(LOWER(CAST(${devices.id} AS TEXT)) = LOWER(${clean}) OR LOWER(${devices.deviceCode}) = LOWER(${clean}))`)
    .limit(1);
  return rows[0] || null;
}

async function resolveInstrumentInfo(sensorId) {
  const clean = String(sensorId || '').trim();
  if (!clean) return null;
  const rows = await db
    .select({ id: instruments.id, instrumentCode: instruments.instrumentCode, organizationId: instruments.organizationId })
    .from(instruments)
    .where(sql`(LOWER(CAST(${instruments.id} AS TEXT)) = LOWER(${clean}) OR LOWER(${instruments.instrumentCode}) = LOWER(${clean}))`)
    .limit(1);
  return rows[0] || null;
}

async function fetchSeriesForConfigItem(item, startDate, endDate, limit, user) {
  const rawDevID = String(item.devID || item.deviceId || '').trim();
  const sensorId = String(item.sensorId || item.parameter || '').trim();
  const isTenantScoped = user && user.role !== 'SUPER_ADMIN' && user.organizationId;

  const devInfo = rawDevID ? await resolveDeviceInfo(rawDevID) : null;
  const devID = devInfo?.deviceCode || (devInfo?.id ? String(devInfo.id) : '') || rawDevID;

  // 1. Check if sensorId corresponds to an Instrument ID/Code in instruments/sensor_readings
  if (sensorId) {
    const instInfo = await resolveInstrumentInfo(sensorId);
    if (instInfo && (!isTenantScoped || instInfo.organizationId === user.organizationId)) {
      const instKey = instInfo.instrumentCode || String(instInfo.id);
      const srConds = [
        sql`LOWER(${sensorReadings.instrumentId}) = LOWER(${instKey})`,
        gte(sensorReadings.timestamp, startDate),
        lte(sensorReadings.timestamp, endDate),
      ];
      if (devID) {
        srConds.push(sql`LOWER(${sensorReadings.deviceId}) = LOWER(${devID})`);
      }
      const rows = await db
        .select()
        .from(sensorReadings)
        .where(and(...srConds))
        .orderBy(asc(sensorReadings.timestamp))
        .limit(limit);

      return rows.map((r) => ({
        ts: new Date(r.timestamp).getTime(),
        iso: new Date(r.timestamp).toISOString(),
        val: toFiniteNumber(r.value),
        rawVal: toFiniteNumber(r.rawValue ?? r.value),
        rawPayload: r.rawPayload || {},
      })).filter((p) => p.val !== null);
    }
  }

  // 2. Otherwise query telemetry_records by resolved devID and resolve sensorId as a dynamic parameter
  if (!devID) return [];

  if (isTenantScoped && (!devInfo || devInfo.organizationId !== user.organizationId)) {
    return [];
  }

  const trRows = await db
    .select()
    .from(telemetryRecords)
    .where(and(
      sql`LOWER(${telemetryRecords.deviceId}) = LOWER(${devID})`,
      gte(telemetryRecords.timestamp, startDate),
      lte(telemetryRecords.timestamp, endDate)
    ))
    .orderBy(asc(telemetryRecords.timestamp))
    .limit(limit);

  return trRows.map((r) => {
    const dynamicMap = extractDynamicParameters(r, false);
    const val = sensorId ? resolveParamCaseInsensitive(dynamicMap, sensorId) : dynamicMap.xTilt;
    const rawMap = r.rawPayload && typeof r.rawPayload === 'object' ? extractDynamicParameters({ rawPayload: r.rawPayload }, true) : {};
    const rawVal = sensorId ? (resolveParamCaseInsensitive(rawMap, sensorId) ?? val) : val;
    return {
      ts: new Date(r.timestamp).getTime(),
      iso: new Date(r.timestamp).toISOString(),
      val: toFiniteNumber(val),
      rawVal: toFiniteNumber(rawVal),
      rawPayload: r.rawPayload || {},
    };
  }).filter((p) => p.val !== null);
}

export async function executeDynamicTelemetryQuery(input = {}, user = null) {
  const type = String(input.type || 'seriesDP').trim() === 'singleDP' ? 'singleDP' : 'seriesDP';
  const timeZone = String(input.timeZone || 'Asia/Kolkata').trim();
  const intervalStr = String(input.interval || (type === 'seriesDP' ? '5m' : 'raw')).trim();
  const intervalMs = parseIntervalMs(intervalStr);

  const endDate = parseDateVal(input.endTime ?? input.toDatetime ?? input.to) || new Date();
  const startDate = parseDateVal(input.startTime ?? input.fromDatetime ?? input.from)
    || new Date(endDate.getTime() - 24 * 3600 * 1000);
  const limit = Math.max(1, Math.min(10000, parseInt(input.limit || '5000', 10) || 5000));

  const config = Array.isArray(input.config) ? input.config : [];
  const data = [];

  for (const item of config) {
    const label = item.label || item.sensorId || item.devID || 'Sensor';
    const devID = item.devID || item.deviceId || '';
    const sensorId = item.sensorId || item.parameter || '';
    const operator = item.operator || 'lastDP';
    const precision = Number.isInteger(item.precision) ? item.precision : parseInt(item.precision || '2', 10);

    const points = await fetchSeriesForConfigItem(item, startDate, endDate, limit, user);

    let formattedData = {};
    let formattedRawData = {};

    if (type === 'singleDP') {
      if (points.length > 0) {
        const stats = { min: points[0].val, max: points[0].val, sum: 0, count: 0, last: points[points.length - 1].val };
        const rawStats = { min: points[0].rawVal, max: points[0].rawVal, sum: 0, count: 0, last: points[points.length - 1].rawVal };
        for (const p of points) {
          if (p.val < stats.min) stats.min = p.val;
          if (p.val > stats.max) stats.max = p.val;
          stats.sum += p.val;
          stats.count += 1;

          if (p.rawVal < rawStats.min) rawStats.min = p.rawVal;
          if (p.rawVal > rawStats.max) rawStats.max = p.rawVal;
          rawStats.sum += p.rawVal;
          rawStats.count += 1;
        }
        const lastPt = points[points.length - 1];
        formattedData = {
          timestamp: lastPt.iso,
          value: applyOperator(stats, operator, precision),
        };
        formattedRawData = {
          timestamp: lastPt.iso,
          value: applyOperator(rawStats, operator, precision),
          rawPayload: lastPt.rawPayload,
        };
      }
    } else {
      // seriesDP: bucket by intervalMs if > 0, else return each timestamp
      if (intervalMs > 0) {
        const buckets = new Map();
        for (const p of points) {
          const bTs = Math.floor(p.ts / intervalMs) * intervalMs;
          if (!buckets.has(bTs)) {
            buckets.set(bTs, {
              val: { min: p.val, max: p.val, sum: p.val, count: 1, last: p.val },
              raw: { min: p.rawVal, max: p.rawVal, sum: p.rawVal, count: 1, last: p.rawVal },
            });
          } else {
            const b = buckets.get(bTs);
            if (p.val < b.val.min) b.val.min = p.val;
            if (p.val > b.val.max) b.val.max = p.val;
            b.val.sum += p.val;
            b.val.count += 1;
            b.val.last = p.val;

            if (p.rawVal < b.raw.min) b.raw.min = p.rawVal;
            if (p.rawVal > b.raw.max) b.raw.max = p.rawVal;
            b.raw.sum += p.rawVal;
            b.raw.count += 1;
            b.raw.last = p.rawVal;
          }
        }

        for (const [bTs, b] of Array.from(buckets.entries()).sort((a, c) => a[0] - c[0])) {
          const iso = new Date(bTs).toISOString();
          formattedData[iso] = applyOperator(b.val, operator, precision);
          formattedRawData[iso] = applyOperator(b.raw, operator, precision);
        }
      } else {
        for (const p of points) {
          formattedData[p.iso] = roundWithPrecision(p.val, precision);
          formattedRawData[p.iso] = roundWithPrecision(p.rawVal, precision);
        }
      }
    }

    const entry = {
      label,
      devID,
      sensorId,
      operator,
      precision,
    };
    if (item.color) entry.color = item.color;
    entry.data = formattedData;
    entry.rawData = formattedRawData;
    data.push(entry);
  }

  return {
    success: true,
    type,
    timeRange: {
      start: startDate.toISOString(),
      end: endDate.toISOString(),
      timeZone,
    },
    interval: intervalStr,
    data,
  };
}

export async function discoverDynamicParameters(deviceIds = [], sensorIds = [], user = null) {
  const isTenantScoped = user && user.role !== 'SUPER_ADMIN' && user.organizationId;
  const devParams = {};
  const sensorParams = {};

  for (const devId of deviceIds) {
    const devInfo = await resolveDeviceInfo(devId);
    if (isTenantScoped && (!devInfo || devInfo.organizationId !== user.organizationId)) {
      continue;
    }
    const resolvedDevId = devInfo?.deviceCode || (devInfo?.id ? String(devInfo.id) : '') || String(devId);
    const rows = await db
      .select()
      .from(telemetryRecords)
      .where(sql`LOWER(${telemetryRecords.deviceId}) = LOWER(${resolvedDevId})`)
      .orderBy(desc(telemetryRecords.timestamp))
      .limit(1);
    devParams[devId] = rows.length > 0 ? Object.keys(extractDynamicParameters(rows[0], false)).sort() : [];
  }

  for (const sId of sensorIds) {
    const instInfo = await resolveInstrumentInfo(sId);
    const resolvedSId = instInfo?.instrumentCode || String(sId);
    const rows = await db
      .select()
      .from(sensorReadings)
      .where(sql`LOWER(${sensorReadings.instrumentId}) = LOWER(${resolvedSId})`)
      .orderBy(desc(sensorReadings.timestamp))
      .limit(1);
    sensorParams[sId] = rows.length > 0 ? Object.keys(extractDynamicParameters(rows[0], true)).sort() : [];
  }

  return { devices: devParams, sensors: sensorParams };
}
