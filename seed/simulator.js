import dotenv from 'dotenv';
import pkg from 'pg';
import { DAM_SEED } from './damSeedData.js';

dotenv.config();

const { Pool } = pkg;

const INGEST_URL = process.env.INGEST_URL || 'http://localhost:8190/ingest';
const INTERVAL_MS = parseInt(process.env.SIM_INTERVAL_MS || '10000', 10);
const RUN_ONCE = process.argv.includes('--once') || process.env.SIM_ONCE === 'true';

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5433', 10),
  database: process.env.DB_NAME || 'tiltmeter_db',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgrespassword',
});

function jitter(base, pct = 0.025, step = 0) {
  const wave = Math.sin(step * 0.45) * (Math.abs(base) * pct || 0.01);
  const noise = (Math.random() - 0.5) * (Math.abs(base) * (pct * 0.5) || 0.005);
  return Number((base + wave + noise).toFixed(4));
}

async function loadTargets() {
  // Start with DAM_SEED devices & instruments, and merge any additional rows from PostgreSQL
  const deviceMap = new Map();
  for (const d of DAM_SEED.devices) {
    deviceMap.set(d.id, {
      deviceId: d.id,
      name: d.name,
      category: d.category,
      deviceModel: d.deviceModel,
      baseTiltX: d.baseTiltX ?? 0.1,
      baseTiltY: d.baseTiltY ?? -0.05,
      baseTemp: d.baseTemp ?? 22.0,
      batteryVoltage: 3.92,
      csq: 24,
    });
  }

  const sensorMap = new Map();
  for (const inst of DAM_SEED.instruments) {
    sensorMap.set(inst.id, {
      instrumentId: inst.id,
      deviceId: inst.associatedDeviceId,
      channelCode: inst.channelCode,
      sensorType: inst.instrumentType,
      parameterName: inst.parameterName,
      unit: inst.unit,
      rawUnit: inst.rawUnit,
      baseValue: inst.baseValue,
      latitude: inst.latitude,
      longitude: inst.longitude,
    });
  }

  try {
    const devRes = await pool.query('SELECT "deviceCode", name, category, "deviceModel", temperature FROM devices');
    for (const row of devRes.rows || []) {
      const code = row.deviceCode;
      if (!code || deviceMap.has(code)) continue;
      deviceMap.set(code, {
        deviceId: code,
        name: row.name || code,
        category: row.category || 'Standalone device',
        deviceModel: row.deviceModel || 'Generic-Sensor',
        baseTiltX: 0.12,
        baseTiltY: 0.05,
        baseTemp: row.temperature ?? 23.0,
        batteryVoltage: 3.88,
        csq: 22,
      });
    }

    const instRes = await pool.query('SELECT "instrumentCode", "instrumentType", "associatedDeviceId", "lastValue", "lastUnit", "lastRawUnit", latitude, longitude FROM instruments');
    for (const row of instRes.rows || []) {
      const code = row.instrumentCode;
      if (!code || sensorMap.has(code)) continue;
      sensorMap.set(code, {
        instrumentId: code,
        deviceId: row.associatedDeviceId || 'TEHRI-DL-01',
        channelCode: 'CH1',
        sensorType: row.instrumentType || 'Sensor',
        parameterName: 'value',
        unit: row.lastUnit || 'unit',
        rawUnit: row.lastRawUnit || row.lastUnit || 'unit',
        baseValue: row.lastValue ?? 10.0,
        latitude: row.latitude,
        longitude: row.longitude,
      });
    }
  } catch (err) {
    console.warn('[Simulator] DB lookup skipped, using DAM_SEED only:', err.message);
  }

  return {
    devices: Array.from(deviceMap.values()),
    sensors: Array.from(sensorMap.values()),
  };
}

async function postTelemetry(payload) {
  const res = await fetch(INGEST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${txt}`);
  }
  return res.json().catch(() => ({}));
}

let tick = 0;

async function runCycle() {
  tick += 1;
  const { devices, sensors } = await loadTargets();
  const nowIso = new Date().toISOString();

  let okDevices = 0;
  let okSensors = 0;
  let errors = 0;

  // Group sensors by parent deviceId
  const sensorsByDevice = new Map();
  for (const s of sensors) {
    const key = s.deviceId || 'TEHRI-DL-01';
    if (!sensorsByDevice.has(key)) sensorsByDevice.set(key, []);
    sensorsByDevice.get(key).push(s);
  }

  // 1. Send Device + attached Sensor batch payloads
  for (const dev of devices) {
    const temp = jitter(dev.baseTemp, 0.015, tick);
    const batV = Number((dev.batteryVoltage - (tick % 10) * 0.002).toFixed(2));
    const attached = (sensorsByDevice.get(dev.deviceId) || []).map((s) => {
      const val = jitter(s.baseValue, 0.025, tick);
      return {
        instrumentId: s.instrumentId,
        sensorId: s.instrumentId,
        channelCode: s.channelCode,
        sensorType: s.sensorType,
        parameterName: s.parameterName,
        [s.parameterName]: val,
        value: val,
        rawValue: val,
        unit: s.unit,
        rawUnit: s.rawUnit,
        temperature: temp,
        batteryVoltage: batV,
        csq: dev.csq,
        timestamp: nowIso,
      };
    });

    const devPayload = {
      deviceId: dev.deviceId,
      deviceName: dev.name,
      category: dev.category,
      deviceModel: dev.deviceModel,
      timestamp: nowIso,
      temperature: temp,
      batteryVoltage: batV,
      csq: dev.csq,
      parameters: {
        temperature: temp,
        batteryVoltage: batV,
        csq: dev.csq,
        xTilt: jitter(dev.baseTiltX, 0.04, tick),
        yTilt: jitter(dev.baseTiltY, 0.04, tick),
      },
      sensors: attached,
    };

    try {
      await postTelemetry(devPayload);
      okDevices += 1;
    } catch (err) {
      errors += 1;
      console.error(`❌ [Device ${dev.deviceId}] ${err.message}`);
    }
  }

  // 2. Send individual Sensor packets (for direct instrument-level normalization & risk evaluation)
  let offsetMs = 1;
  for (const s of sensors) {
    const val = jitter(s.baseValue, 0.025, tick);
    const sensorTs = new Date(Date.now() + offsetMs++).toISOString();
    const sensorPacket = {
      deviceId: s.deviceId,
      instrumentId: s.instrumentId,
      sensorId: s.instrumentId,
      channelCode: s.channelCode,
      sensorType: s.sensorType,
      parameterName: s.parameterName,
      [s.parameterName]: val,
      value: val,
      rawValue: val,
      unit: s.unit,
      rawUnit: s.rawUnit,
      temperature: jitter(22.4, 0.02, tick),
      batteryVoltage: 3.91,
      csq: 24,
      latitude: s.latitude,
      longitude: s.longitude,
      timestamp: sensorTs,
    };

    try {
      await postTelemetry(sensorPacket);
      okSensors += 1;
    } catch (err) {
      errors += 1;
      console.error(`❌ [Sensor ${s.instrumentId}] ${err.message}`);
    }
  }

  console.log(
    `📡 [Tick #${tick}] ${nowIso} | Devices: ${okDevices}/${devices.length} | Sensors: ${okSensors}/${sensors.length} | Errors: ${errors}`
  );
}

async function main() {
  console.log('===============================================================');
  console.log('🚀 Tehri Dam Device & Sensor Telemetry Simulator');
  console.log(`   Ingest Target : ${INGEST_URL}`);
  console.log(`   Mode          : ${RUN_ONCE ? 'Single-shot (--once)' : `Continuous every ${INTERVAL_MS}ms`}`);
  console.log('===============================================================');

  await runCycle();

  if (RUN_ONCE) {
    await pool.end().catch(() => {});
    return;
  }

  const timer = setInterval(() => {
    runCycle().catch((err) => console.error('[Simulator Cycle Error]:', err.message));
  }, INTERVAL_MS);

  const shutdown = async () => {
    clearInterval(timer);
    await pool.end().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch(async (err) => {
  console.error('❌ Simulator failed:', err.message);
  await pool.end().catch(() => {});
  process.exit(1);
});
