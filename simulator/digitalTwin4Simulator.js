/**
 * Standalone Telemetry & Multi-Sensor Simulator for Digital Twin 4 (Tehri Garhwal Dam).
 *
 * Streams smooth, physically realistic schema-v2 packets for dataloggers ABCDEF0004..ABCDEF0008
 * and all 14 linked sensors to the Go DataNormalization HTTP ingestion endpoint
 * (`POST http://localhost:8090/api/telemetry/ingest/:deviceId` -> Valkey -> NATS -> `stor_data` -> TimescaleDB):
 *   - PostgreSQL/TimescaleDB `telemetry_records`, `sensor_readings`, `raw_telemetry_data`, `devices`, and `instruments`
 *   - `/digital-twin/4` 3D viewer labels, sensor drawers, and trend charts
 *   - Reports, Custom Reports, Trends, and Historical Data
 *
 * Usage (from `tiltmiter-main/`):
 *   node simulator/digitalTwin4Simulator.js                  # Live stream every 10s to localhost:8090
 *   node simulator/digitalTwin4Simulator.js --backfill 24    # Backfill 24h (15m steps) + live stream
 *   node simulator/digitalTwin4Simulator.js --once           # Send 1 live cycle and exit
 *   node simulator/digitalTwin4Simulator.js --interval 5     # Live stream every 5s
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';

const API_BASE_URL = (process.env.INGEST_BASE_URL || process.env.API_BASE_URL || 'http://localhost:8090').replace(/\/+$/, '');
const DEFAULT_INTERVAL_SEC = Number(process.env.SIM_INTERVAL_SEC || 10);
const DEFAULT_BACKFILL_STEP_MIN = 15;

let simStartupTimer = null;
let simIntervalTimer = null;

/**
 * Exact 5 dataloggers and 14 sensors configured for /digital-twin/4 (Project 1001, Site 1006).
 * All engineering values remain smooth and well within warning/critical thresholds (10 / 20).
 */
const DIGITAL_TWIN_4_DEVICES = [
  {
    deviceId: 'ABCDEF0004',
    label: 'Joint & Crack Meters',
    phaseOffset: 0.2,
    baseTemp: 24.4,
    baseBattery: 12.64,
    baseCsq: 26,
    baseRoll: 0.016,
    basePitch: -0.011,
    baseXDisp: 0.22,
    baseYDisp: -0.1,
    sensors: [
      {
        instrumentId: 'INST-CRACK-01',
        channelCode: 'CH 1',
        sensorType: 'Crackmeter',
        interfaceType: 'Vibrating wire',
        unit: 'mm',
        rawUnit: 'Hz',
        baseVal: 1.42,
        ampVal: 0.14,
        baseRaw: 2450.0,
        rawScale: -85.0,
        decimals: 2,
        rawDecimals: 1,
      },
      {
        instrumentId: 'INST02',
        channelCode: 'CH 2',
        sensorType: 'Load cell',
        interfaceType: 'Wheatstone bridge',
        unit: 'kN',
        rawUnit: 'mV/V',
        baseVal: 6.15,
        ampVal: 0.35,
        baseRaw: 1.82,
        rawScale: 0.22,
        decimals: 2,
        rawDecimals: 3,
      },
    ],
  },
  {
    deviceId: 'ABCDEF0005',
    label: 'Structural displacement and right slope stability',
    phaseOffset: 1.1,
    baseTemp: 24.9,
    baseBattery: 12.6,
    baseCsq: 25,
    baseRoll: -0.021,
    basePitch: 0.018,
    baseXDisp: 0.34,
    baseYDisp: 0.16,
    sensors: [
      {
        instrumentId: 'CRACK-0001',
        channelCode: 'CH 1',
        sensorType: 'Crackmeter',
        interfaceType: 'Vibrating wire',
        unit: 'mm',
        rawUnit: 'Hz',
        baseVal: 1.82,
        ampVal: 0.16,
        baseRaw: 2410.0,
        rawScale: -78.0,
        decimals: 2,
        rawDecimals: 1,
      },
      {
        instrumentId: 'STRAIN-0001',
        channelCode: 'CH 2',
        sensorType: 'Strain gauge',
        interfaceType: 'Vibrating wire',
        unit: 'με',
        rawUnit: 'Hz',
        baseVal: 6.4,
        ampVal: 0.45,
        baseRaw: 1910.0,
        rawScale: 32.0,
        decimals: 2,
        rawDecimals: 1,
      },
      {
        instrumentId: 'TLT0001',
        channelCode: 'CH 3',
        sensorType: 'Tiltmeter',
        interfaceType: 'Digital',
        unit: '°',
        rawUnit: 'deg',
        baseVal: 0.024,
        ampVal: 0.006,
        baseRaw: 0.024,
        rawScale: 1.0,
        decimals: 3,
        rawDecimals: 3,
      },
    ],
  },
  {
    deviceId: 'ABCDEF0006',
    label: 'Foundation safety and seepage monitoring',
    phaseOffset: 2.0,
    baseTemp: 23.4,
    baseBattery: 12.71,
    baseCsq: 27,
    baseRoll: 0.013,
    basePitch: 0.019,
    baseXDisp: -0.16,
    baseYDisp: 0.26,
    sensors: [
      {
        instrumentId: 'EXTENSO-0001',
        channelCode: 'CH 1',
        sensorType: 'Extensometer',
        interfaceType: 'Vibrating wire',
        unit: 'mm',
        rawUnit: 'Hz',
        baseVal: 2.15,
        ampVal: 0.18,
        baseRaw: 2280.0,
        rawScale: -62.0,
        decimals: 2,
        rawDecimals: 1,
      },
      {
        instrumentId: 'GNSS-0001',
        channelCode: 'CH 2',
        sensorType: 'GNSS station',
        interfaceType: 'RS485',
        unit: 'mm',
        rawUnit: 'NMEA',
        baseVal: 1.65,
        ampVal: 0.2,
        baseRaw: 1.65,
        rawScale: 1.0,
        decimals: 2,
        rawDecimals: 2,
      },
      {
        instrumentId: 'TILT-0002',
        channelCode: 'CH 3',
        sensorType: 'Tiltmeter',
        interfaceType: 'Digital',
        unit: '°',
        rawUnit: 'deg',
        baseVal: 0.029,
        ampVal: 0.007,
        baseRaw: 0.029,
        rawScale: 1.0,
        decimals: 3,
        rawDecimals: 3,
      },
    ],
  },
  {
    deviceId: 'ABCDEF0007',
    label: 'Reservoir and environmental monitoring',
    phaseOffset: 2.9,
    baseTemp: 22.8,
    baseBattery: 12.68,
    baseCsq: 26,
    baseRoll: 0.009,
    basePitch: -0.015,
    baseXDisp: 0.14,
    baseYDisp: -0.19,
    sensors: [
      {
        instrumentId: 'PZ-0002',
        channelCode: 'CH 1',
        sensorType: 'Piezometer',
        interfaceType: 'Vibrating wire',
        unit: 'kPa',
        rawUnit: 'Hz',
        baseVal: 6.2,
        ampVal: 0.45,
        baseRaw: 2180.0,
        rawScale: -24.0,
        decimals: 2,
        rawDecimals: 1,
      },
      {
        instrumentId: 'SLEEP-0001',
        channelCode: 'CH 2',
        sensorType: 'Seepage / V-notch meter',
        interfaceType: 'Ultrasonic',
        unit: 'L/s',
        rawUnit: 'mm',
        baseVal: 2.45,
        ampVal: 0.18,
        baseRaw: 118.0,
        rawScale: 18.0,
        decimals: 2,
        rawDecimals: 1,
      },
      {
        instrumentId: 'ST-0001',
        channelCode: 'CH 3',
        sensorType: 'Strain gauge',
        interfaceType: 'Vibrating wire',
        unit: 'με',
        rawUnit: 'Hz',
        baseVal: 5.25,
        ampVal: 0.38,
        baseRaw: 1940.0,
        rawScale: 28.0,
        decimals: 2,
        rawDecimals: 1,
      },
    ],
  },
  {
    deviceId: 'ABCDEF0008',
    label: 'Downstream hydraulic monitoring',
    phaseOffset: 3.8,
    baseTemp: 23.9,
    baseBattery: 12.75,
    baseCsq: 28,
    baseRoll: -0.011,
    basePitch: 0.015,
    baseXDisp: -0.14,
    baseYDisp: 0.24,
    sensors: [
      {
        instrumentId: 'MESH-0001',
        channelCode: 'CH 1',
        sensorType: 'Mesh tension sensor',
        interfaceType: 'Wheatstone bridge',
        unit: 'kN',
        rawUnit: 'mV/V',
        baseVal: 4.85,
        ampVal: 0.3,
        baseRaw: 1.64,
        rawScale: 0.24,
        decimals: 2,
        rawDecimals: 3,
      },
      {
        instrumentId: 'WATER-0001',
        channelCode: 'CH 2',
        sensorType: 'Water level sensor',
        interfaceType: '4-20mA',
        unit: 'm',
        rawUnit: 'mA',
        baseVal: 4.62,
        ampVal: 0.22,
        rawMode: '4-20mA',
        maxRange: 10.0,
        decimals: 2,
        rawDecimals: 2,
      },
      {
        instrumentId: 'EXTENSO-0002',
        channelCode: 'CH 3',
        sensorType: 'Extensometer',
        interfaceType: 'Vibrating wire',
        unit: 'mm',
        rawUnit: 'Hz',
        baseVal: 1.88,
        ampVal: 0.15,
        baseRaw: 2350.0,
        rawScale: -70.0,
        decimals: 2,
        rawDecimals: 1,
      },
    ],
  },
];

function roundTo(val, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

/**
 * Smooth multi-harmonic curve without abrupt jumps across 10s-15m intervals.
 */
function smoothCurve(timestampMs, primaryPeriodMs, phase) {
  const primary = Math.sin((2 * Math.PI * timestampMs) / primaryPeriodMs + phase);
  const secondary = Math.sin((2 * Math.PI * timestampMs) / (primaryPeriodMs * 0.37) + phase * 1.4) * 0.2;
  const microRipple = Math.sin((2 * Math.PI * timestampMs) / (25 * 60 * 1000) + phase * 2.3) * 0.05;
  return primary * 0.75 + secondary + microRipple;
}

function parseCliArgs(argv) {
  const opts = {
    once: false,
    backfillHours: 0,
    intervalSec: DEFAULT_INTERVAL_SEC,
    stepMinutes: DEFAULT_BACKFILL_STEP_MIN,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--once') {
      opts.once = true;
    } else if (arg === '--backfill') {
      const next = argv[i + 1];
      if (next && !next.startsWith('--') && !Number.isNaN(Number(next))) {
        opts.backfillHours = Math.max(1, Number(next));
        i += 1;
      } else {
        opts.backfillHours = 24;
      }
    } else if (arg === '--interval') {
      const next = argv[i + 1];
      if (next && !Number.isNaN(Number(next))) {
        opts.intervalSec = Math.max(2, Number(next));
        i += 1;
      }
    } else if (arg === '--step-min') {
      const next = argv[i + 1];
      if (next && !Number.isNaN(Number(next))) {
        opts.stepMinutes = Math.max(1, Number(next));
        i += 1;
      }
    }
  }

  return opts;
}

function computeSensorPacket(spec, timestampMs, phaseBase, deviceTemp) {
  const drift = smoothCurve(timestampMs, 12 * 60 * 60 * 1000, phaseBase);
  const value = roundTo(Math.max(0.005, spec.baseVal + spec.ampVal * drift), spec.decimals);

  let rawValue;
  if (spec.rawMode === '4-20mA') {
    const ratio = Math.min(1, Math.max(0, value / (spec.maxRange || 10)));
    rawValue = roundTo(4.0 + ratio * 16.0, spec.rawDecimals);
  } else if (spec.rawUnit === spec.unit || spec.rawUnit === 'deg' || spec.rawUnit === 'NMEA') {
    rawValue = value;
  } else {
    const delta = value - spec.baseVal;
    rawValue = roundTo(spec.baseRaw + delta * spec.rawScale, spec.rawDecimals);
  }

  return {
    instrumentId: spec.instrumentId,
    channelCode: spec.channelCode,
    sensorType: spec.sensorType,
    interfaceType: spec.interfaceType,
    rawValue,
    rawUnit: spec.rawUnit,
    value,
    unit: spec.unit,
    temperature: roundTo(deviceTemp + drift * 0.15, 1),
    status: 'NORMAL',
    alarmActive: false,
  };
}

function buildDevicePayload(deviceSpec, timestampMs, uptimeStartMs) {
  const p = deviceSpec.phaseOffset;
  const diurnal = smoothCurve(timestampMs, 24 * 60 * 60 * 1000, p);
  const thermal = smoothCurve(timestampMs, 6 * 60 * 60 * 1000, p * 1.8);

  const roll = roundTo(deviceSpec.baseRoll + 0.006 * diurnal + 0.002 * thermal, 4);
  const pitch = roundTo(deviceSpec.basePitch + 0.005 * thermal, 4);
  const yaw = 0.0;
  const tiltMag = roundTo(Math.sqrt(roll * roll + pitch * pitch), 4);

  const xDisp = roundTo(deviceSpec.baseXDisp + 0.04 * diurnal, 3);
  const yDisp = roundTo(deviceSpec.baseYDisp + 0.03 * thermal, 3);
  const zDisp = 0.0;
  const totalDisp = roundTo(Math.sqrt(xDisp * xDisp + yDisp * yDisp), 3);

  const temperature = roundTo(deviceSpec.baseTemp + 1.5 * diurnal + 0.3 * thermal, 1);
  const batteryVoltage = roundTo(deviceSpec.baseBattery + 0.12 * diurnal, 2);
  const csq = Math.max(22, Math.min(29, Math.round(deviceSpec.baseCsq + 1.5 * thermal)));

  const vibRMS = roundTo(0.0035 + Math.abs(thermal) * 0.002, 4);
  const vibPeak = roundTo(vibRMS * 2.3, 4);

  const sensors = deviceSpec.sensors.map((s, idx) =>
    computeSensorPacket(s, timestampMs, p + (idx + 1) * 0.75, temperature)
  );

  return {
    deviceId: deviceSpec.deviceId,
    schemaVersion: 2,
    timestamp: new Date(timestampMs).toISOString(),
    sampleUptimeMs: Math.max(1000, Math.round(timestampMs - uptimeStartMs + 1_200_000)),
    tilt: {
      roll,
      pitch,
      yaw,
      tilt: tiltMag,
      tiltStatus: 'NORMAL',
    },
    displacement: {
      xDisplacement_mm: xDisp,
      yDisplacement_mm: yDisp,
      zDisplacement_mm: zDisp,
      totalDisplacement_mm: totalDisp,
    },
    vibration: {
      vibrationRMS: vibRMS,
      vibrationPeak: vibPeak,
      vibrationStatus: 'NORMAL',
    },
    environment: { temperature },
    power: { batteryVoltage },
    network: { csq },
    alarmActive: false,
    motionClassification: 'STABLE',
    sensors,
  };
}

async function postTelemetry(deviceId, payload, baseUrl = API_BASE_URL) {
  const url = `${baseUrl}/api/telemetry/ingest/${encodeURIComponent(deviceId)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status} from ${url}: ${text}`);
  }
  return res.json();
}

async function sendCycle(timestampMs, uptimeStartMs, quiet = false, baseUrl = API_BASE_URL) {
  const results = await Promise.allSettled(
    DIGITAL_TWIN_4_DEVICES.map(async (dev) => {
      const payload = buildDevicePayload(dev, timestampMs, uptimeStartMs);
      await postTelemetry(dev.deviceId, payload, baseUrl);
      return {
        deviceId: dev.deviceId,
        sensors: payload.sensors.map((s) => `${s.instrumentId}=${s.value}${s.unit}`).join(', '),
      };
    })
  );

  let okCount = 0;
  for (const r of results) {
    if (r.status === 'fulfilled') {
      okCount += 1;
      if (!quiet) {
        console.log(`  ✔ ${r.value.deviceId} -> ${r.value.sensors}`);
      }
    } else {
      console.error(`  ✖ Error: ${r.reason?.message || r.reason}`);
    }
  }
  return okCount;
}

async function runBackfill(hours, stepMinutes, uptimeStartMs, baseUrl = API_BASE_URL) {
  const nowMs = Date.now();
  const totalSteps = Math.floor((hours * 60) / stepMinutes);
  console.log(
    `⏳ Backfilling ${hours}h of historical telemetry (${totalSteps} timestamps × ${DIGITAL_TWIN_4_DEVICES.length} devices)...`
  );

  for (let step = totalSteps; step >= 1; step -= 1) {
    const ts = nowMs - step * stepMinutes * 60 * 1000;
    await sendCycle(ts, uptimeStartMs, true, baseUrl);
  }
  console.log(`✅ Backfill complete (${totalSteps * DIGITAL_TWIN_4_DEVICES.length} packets sent).`);
}

/**
 * Starts the Digital Twin 4 simulator loop (safe to invoke from backend server startup).
 */
export function startDigitalTwin4Simulator({
  apiBaseUrl = API_BASE_URL,
  intervalSec = DEFAULT_INTERVAL_SEC,
  initialDelayMs = 4000,
  quiet = true,
} = {}) {
  if (process.env.DIGITAL_TWIN_4_SIMULATOR_ENABLED === 'false') {
    console.log('ℹ️ [Digital Twin 4 Simulator] Disabled by DIGITAL_TWIN_4_SIMULATOR_ENABLED=false');
    return;
  }

  stopDigitalTwin4Simulator();

  const baseUrl = String(apiBaseUrl).replace(/\/+$/, '');
  const uptimeStartMs = Date.now() - 24 * 60 * 60 * 1000;
  let isRunning = false;

  const runTick = async () => {
    if (isRunning) return;
    isRunning = true;
    try {
      if (!quiet) {
        console.log(`\n📤 [${new Date().toISOString()}] Live tick`);
      }
      await sendCycle(Date.now(), uptimeStartMs, quiet, baseUrl);
    } catch (err) {
      console.warn('[Digital Twin 4 Simulator] Tick error:', err?.message || err);
    } finally {
      isRunning = false;
    }
  };

  console.log(
    `🚀 [Digital Twin 4 Simulator] Scheduled against ${baseUrl} (every ${intervalSec}s for ${DIGITAL_TWIN_4_DEVICES.length} devices / 14 sensors)`
  );

  if (initialDelayMs > 0) {
    simStartupTimer = setTimeout(() => {
      simStartupTimer = null;
      runTick();
      simIntervalTimer = setInterval(runTick, intervalSec * 1000);
    }, initialDelayMs);
  } else {
    runTick();
    simIntervalTimer = setInterval(runTick, intervalSec * 1000);
  }
}

/**
 * Stops the embedded Digital Twin 4 simulator cleanly during server shutdown.
 */
export function stopDigitalTwin4Simulator() {
  if (simStartupTimer) {
    clearTimeout(simStartupTimer);
    simStartupTimer = null;
  }
  if (simIntervalTimer) {
    clearInterval(simIntervalTimer);
    simIntervalTimer = null;
  }
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const uptimeStartMs = Date.now() - 24 * 60 * 60 * 1000;

  console.log(`🚀 Digital Twin 4 Simulator starting against ${API_BASE_URL}`);
  console.log(
    `📡 Devices: ${DIGITAL_TWIN_4_DEVICES.map((d) => `${d.deviceId}(${d.sensors.length} sensors)`).join(' | ')}`
  );

  if (opts.backfillHours > 0) {
    await runBackfill(opts.backfillHours, opts.stepMinutes, uptimeStartMs, API_BASE_URL);
  }

  console.log(`\n📤 [${new Date().toISOString()}] Sending live telemetry batch...`);
  await sendCycle(Date.now(), uptimeStartMs, false, API_BASE_URL);

  if (opts.once) {
    console.log('🏁 Completed (--once mode).');
    return;
  }

  console.log(`\n⏱️ Streaming live telemetry every ${opts.intervalSec}s (Press Ctrl+C to stop)...`);
  startDigitalTwin4Simulator({
    apiBaseUrl: API_BASE_URL,
    intervalSec: opts.intervalSec,
    initialDelayMs: opts.intervalSec * 1000,
    quiet: false,
  });

  const shutdown = () => {
    stopDigitalTwin4Simulator();
    console.log('\n🛑 Digital Twin 4 Simulator stopped.');
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

const isDirectExecution =
  Boolean(process.argv[1]) && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  main().catch((err) => {
    console.error('❌ Simulator fatal error:', err);
    process.exit(1);
  });
}
