import dotenv from 'dotenv';
import pkg from 'pg';
import { LAND_DISPLACEMENT_SEED } from './landDisplacementSeedData.js';

dotenv.config();

const { Pool } = pkg;

const INGEST_URL = process.env.INGEST_URL || 'http://localhost:8190/ingest';
const INTERVAL_MS = parseInt(process.env.SIM_INTERVAL_MS || '30000', 10); // 30s default interval
const RUN_ONCE = process.argv.includes('--once') || process.env.SIM_ONCE === 'true';

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5433', 10),
  database: process.env.DB_NAME || 'tiltmeter_db',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgrespassword',
});

function jitter(base, pct = 0.03, step = 0) {
  const wave = Math.sin(step * 0.4) * (Math.abs(base) * pct || 0.01);
  const noise = (Math.random() - 0.5) * (Math.abs(base) * (pct * 0.6) || 0.005);
  return Number((base + wave + noise).toFixed(4));
}

async function loadLandDisplacementTargets() {
  const deviceMap = new Map();
  for (const d of LAND_DISPLACEMENT_SEED.devices) {
    deviceMap.set(d.id, {
      deviceId: d.id,
      name: d.name,
      siteId: d.siteId,
      zoneId: d.structureId,
      category: d.category,
      deviceModel: d.deviceModel,
      communicationType: d.communicationType || 'LoRaWAN',
      baseTiltX: d.baseTiltX ?? 0.2,
      baseTiltY: d.baseTiltY ?? -0.1,
      baseAccelX: d.baseAccelX ?? 0.015,
      baseAccelY: d.baseAccelY ?? -0.01,
      baseDispX: d.baseDispX ?? 3.5,
      baseDispY: d.baseDispY ?? -1.8,
      baseTemp: d.baseTemp ?? 16.0,
      batteryVoltage: d.batteryVoltage ?? 3.92,
      csq: d.csq ?? 24,
      rssi: d.rssi ?? -72,
    });
  }

  const sensorMap = new Map();
  for (const inst of LAND_DISPLACEMENT_SEED.instruments) {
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

  // Merge any additional Land Displacement DB devices starting with LD-
  try {
    const devRes = await pool.query(
      `SELECT "deviceCode", name, "siteId", "structureId", category, "deviceModel", "communicationType", temperature
       FROM devices WHERE "deviceCode" LIKE 'LD-%'`
    );
    for (const row of devRes.rows || []) {
      const code = row.deviceCode;
      if (!code || deviceMap.has(code)) continue;
      deviceMap.set(code, {
        deviceId: code,
        name: row.name || code,
        siteId: row.siteId || 'SITE-LD-JOSHIMATH-UPPER',
        zoneId: row.structureId || 'ZONE-LD-SINGHDHAR',
        category: row.category || 'Standalone device',
        deviceModel: row.deviceModel || 'InclinoX-Pro',
        communicationType: row.communicationType || 'LoRaWAN',
        baseTiltX: 0.25,
        baseTiltY: 0.12,
        baseAccelX: 0.018,
        baseAccelY: 0.011,
        baseDispX: 4.2,
        baseDispY: 2.1,
        baseTemp: row.temperature ?? 16.0,
        batteryVoltage: 3.9,
        csq: 23,
        rssi: -74,
      });
    }
  } catch (err) {
    console.warn('[LandDisplacementSimulator] DB lookup skipped, using static seed:', err.message);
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
  const { devices, sensors } = await loadLandDisplacementTargets();
  const nowIso = new Date().toISOString();

  let okDevices = 0;
  let okSensors = 0;
  let errors = 0;

  const sensorsByDevice = new Map();
  for (const s of sensors) {
    const key = s.deviceId || 'LD-GW-01';
    if (!sensorsByDevice.has(key)) sensorsByDevice.set(key, []);
    sensorsByDevice.get(key).push(s);
  }

  // 1. Send dynamic multi-parameter packet for each Device / Gateway
  for (const dev of devices) {
    const tiltX = jitter(dev.baseTiltX, 0.04, tick);
    const tiltY = jitter(dev.baseTiltY, 0.04, tick);
    const tiltZ = jitter(0.05, 0.08, tick);
    const resultantTilt = Number(Math.hypot(tiltX, tiltY).toFixed(4));

    const angleX = jitter(tiltX * 1.02, 0.03, tick);
    const angleY = jitter(tiltY * 1.02, 0.03, tick);

    const accelX = jitter(dev.baseAccelX, 0.08, tick);
    const accelY = jitter(dev.baseAccelY, 0.08, tick);
    const accelZ = jitter(9.806, 0.002, tick);
    const accelMag = Number(Math.sqrt(accelX * accelX + accelY * accelY + accelZ * accelZ).toFixed(4));

    const dispX = jitter(dev.baseDispX, 0.03, tick);
    const dispY = jitter(dev.baseDispY, 0.03, tick);
    const dispZ = jitter(-0.8, 0.05, tick);
    const totalDisp = Number(Math.sqrt(dispX * dispX + dispY * dispY + dispZ * dispZ).toFixed(3));

    const temp = jitter(dev.baseTemp, 0.02, tick);
    const batV = Number((dev.batteryVoltage - (tick % 12) * 0.003).toFixed(2));
    const maxV = dev.batteryVoltage > 6 ? 13.2 : 4.2;
    const minV = dev.batteryVoltage > 6 ? 10.8 : 3.2;
    const batPct = Math.max(5, Math.min(100, Math.round(((batV - minV) / (maxV - minV)) * 100)));

    const csq = Math.max(10, Math.min(31, Math.round(dev.csq + Math.sin(tick * 0.5) * 2)));
    const rssi = Math.round(dev.rssi + Math.sin(tick * 0.5) * 3);
    const snr = Number((7.5 + Math.cos(tick * 0.3) * 1.8).toFixed(1));

    const attached = (sensorsByDevice.get(dev.deviceId) || []).map((s) => {
      const val = jitter(s.baseValue, 0.03, tick);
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
        csq,
        timestamp: nowIso,
      };
    });

    const dynamicPacket = {
      packetType: 'LAND_DISPLACEMENT_TELEMETRY',
      sequenceId: tick,
      deviceId: dev.deviceId,
      deviceName: dev.name,
      siteId: dev.siteId,
      zoneId: dev.zoneId,
      category: dev.category,
      deviceModel: dev.deviceModel,
      timestamp: nowIso,

      // Core dynamic measurements requested
      tilt: {
        x: tiltX,
        y: tiltY,
        z: tiltZ,
        roll: tiltX,
        pitch: tiltY,
        yaw: tiltZ,
        tilt: resultantTilt,
        unit: 'deg',
      },
      angle: {
        x: angleX,
        y: angleY,
        deltaX: angleX,
        deltaY: angleY,
        resultant: resultantTilt,
        unit: 'deg',
      },
      acceleration: {
        x: accelX,
        y: accelY,
        z: accelZ,
        magnitude: accelMag,
        unit: 'm/s2',
      },
      displacement: {
        x: dispX,
        y: dispY,
        z: dispZ,
        xDisplacement_mm: dispX,
        yDisplacement_mm: dispY,
        zDisplacement_mm: dispZ,
        totalDisplacement_mm: totalDisp,
        unit: 'mm',
      },
      temperature: temp,
      environment: {
        temperature: temp,
        humidity: jitter(62.5, 0.03, tick),
      },
      power: {
        batteryVoltage: batV,
        batteryPercentage: batPct,
        chargingStatus: dev.batteryVoltage > 6 ? 'SOLAR_FLOAT' : 'DISCHARGING',
      },
      network: {
        protocol: dev.communicationType,
        csq,
        rssi,
        snr,
        carrier: 'Jio-IoT / LoRa-Backhaul',
      },
      batteryVoltage: batV,
      batteryPct: batPct,
      csq,
      rssi,

      // Flat dynamic parameters dictionary for normalization & time-series queries
      parameters: {
        tiltX,
        tiltY,
        tiltZ,
        resultantTilt,
        angleX,
        angleY,
        accelX,
        accelY,
        accelZ,
        displacementX: dispX,
        displacementY: dispY,
        displacementZ: dispZ,
        totalDisplacement: totalDisp,
        temperature: temp,
        batteryVoltage: batV,
        batteryPct: batPct,
        csq,
        rssi,
        snr,
      },
      sensors: attached,
    };

    try {
      await postTelemetry(dynamicPacket);
      okDevices += 1;
    } catch (err) {
      errors += 1;
      console.error(`❌ [Device ${dev.deviceId}] ${err.message}`);
    }
  }

  // 2. Send individual sensor packets for gateway-attached instruments
  let offsetMs = 1;
  for (const s of sensors) {
    const val = jitter(s.baseValue, 0.03, tick);
    const sensorTs = new Date(Date.now() + offsetMs++).toISOString();
    const sensorPacket = {
      packetType: 'LAND_DISPLACEMENT_SENSOR',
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
      temperature: jitter(16.2, 0.02, tick),
      batteryVoltage: 12.3,
      csq: 25,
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
    `📡 [LandDisp Tick #${tick}] ${nowIso} | Devices/Gateways: ${okDevices}/${devices.length} | Sensors: ${okSensors}/${sensors.length} | Errors: ${errors}`
  );
}

async function main() {
  console.log('===============================================================');
  console.log('🏔️  Land Displacement Multi-Zone Device & Gateway Simulator');
  console.log(`   Ingest Target : ${INGEST_URL}`);
  console.log(`   Mode          : ${RUN_ONCE ? 'Single-shot (--once)' : `Continuous every ${INTERVAL_MS / 1000}s (${INTERVAL_MS}ms)`}`);
  console.log('===============================================================');

  await runCycle();

  if (RUN_ONCE) {
    await pool.end().catch(() => {});
    return;
  }

  const timer = setInterval(() => {
    runCycle().catch((err) => console.error('[LandDisp Simulator Cycle Error]:', err.message));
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
  console.error('❌ Land Displacement Simulator failed:', err.message);
  await pool.end().catch(() => {});
  process.exit(1);
});

