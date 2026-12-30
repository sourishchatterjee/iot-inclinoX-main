import { inMemoryTelemetryStore } from '../../services/telemetryStore.js';
import { querySensorReadingsFromTimescale } from '../../services/timescaleService.js';
import {
  discoverDynamicParameters,
  executeDynamicTelemetryQuery,
  extractDynamicParameters,
  normalizeIdList,
} from './telemetry.dynamic.js';
import {
  findDeviceByIdCaseInsensitive,
  findInstrumentByIdCaseInsensitive,
  findLatestTelemetryRecord,
  findSensorReadingsHistory,
  findTelemetryHistory,
} from './telemetry.model.js';

const parseNum = (v) => {
  if (v === null || v === undefined || v === '' || v === '--') return null;
  const n = typeof v === 'number' ? v : parseFloat(v);
  return !isNaN(n) ? n : null;
};

const parsePctNum = (v, isBattery = false) => {
  if (v === null || v === undefined || v === '' || v === '--') return null;
  if (typeof v === 'string') {
    const t = v.trim();
    if (t.includes('%')) {
      const p = parseFloat(t);
      return Number.isFinite(p) ? Math.min(100, Math.max(0, Math.round(p * 10) / 10)) : null;
    }
    if (!isBattery && /dbm/i.test(t)) {
      const dbm = parseFloat(t);
      if (Number.isFinite(dbm)) {
        return Math.min(100, Math.max(0, Math.round((((dbm - (-113)) / ((-51) - (-113))) * 100) * 10) / 10));
      }
    }
  }
  const n = typeof v === 'number' ? v : parseFloat(v);
  if (!Number.isFinite(n)) return null;
  if (!isBattery && n === 99) return null;
  if (!isBattery && n < 0) {
    return Math.min(100, Math.max(0, Math.round((((n - (-113)) / ((-51) - (-113))) * 100) * 10) / 10));
  }
  return Math.min(100, Math.max(0, Math.round(n * 10) / 10));
};

const firstNonEmptyStr = (...vals) => {
  for (const v of vals) {
    if (v !== undefined && v !== null) {
      const s = String(v).trim();
      if (s !== '' && s !== 'null' && s !== 'undefined') return s;
    }
  }
  return null;
};

const extractFromRecord = (r) => {
  const raw = r.rawPayload || {};
  const accRaw = r.acceleration || raw.acceleration || {};
  const accCurr = r.accelerationCurrent || raw.accelerationCurrent || {};
  const accRef = r.accelerationReference || raw.accelerationReference || {};
  const accDelta = r.accelerationDelta || raw.accelerationDelta || {};
  const gyroObj = r.gyroscope || raw.gyroscope || {};
  const vibObj = r.vibration || raw.vibration || {};
  const envObj = r.environment || raw.environment || {};

  const axG = parseNum(accRaw.ax ?? accRaw.x ?? accCurr.ax ?? accCurr.x ?? accDelta.ax ?? accDelta.x ?? raw.ax ?? raw.axG);
  const ayG = parseNum(accRaw.ay ?? accRaw.y ?? accCurr.ay ?? accCurr.y ?? accDelta.ay ?? accDelta.y ?? raw.ay ?? raw.ayG);
  const azG = parseNum(accRaw.az ?? accRaw.z ?? accCurr.az ?? accCurr.z ?? accDelta.az ?? accDelta.z ?? raw.az ?? raw.azG);
  const accMag = (axG !== null && ayG !== null && azG !== null)
    ? Math.sqrt(axG * axG + ayG * ayG + azG * azG)
    : null;

  const gxDps = parseNum(gyroObj.gx ?? gyroObj.x ?? raw.gx);
  const gyDps = parseNum(gyroObj.gy ?? gyroObj.y ?? raw.gy);
  const gzDps = parseNum(gyroObj.gz ?? gyroObj.z ?? raw.gz);

  const vibRMS = parseNum(r.vibrationRMS ?? vibObj.vibrationRMS ?? vibObj.rms ?? raw.vibrationRMS);
  const vibPeak = parseNum(r.touchVibrationPeak ?? vibObj.vibrationPeak ?? vibObj.peak ?? raw.vibrationPeak);
  const temperature = parseNum(r.temperature ?? envObj.temperature_c ?? envObj.temperature ?? raw.temperature ?? raw.temp);

  return { axG, ayG, azG, accMag, gxDps, gyDps, gzDps, vibRMS, vibPeak, temperature };
};

const formatPoint = (pt, extracted, deviceIdFallback, devCalibration) => {
  const { hasReferenceZero, refX, refY, refZ } = devCalibration;
  const raw = pt.rawPayload || {};
  const rawX = parseNum(pt.xTilt ?? pt.roll ?? raw.tilt?.roll ?? raw.roll);
  const rawY = parseNum(pt.yTilt ?? pt.pitch ?? raw.tilt?.pitch ?? raw.pitch);
  const rawZ = parseNum(pt.zTilt ?? pt.yaw ?? raw.tilt?.yaw ?? raw.yaw);
  const calcRes = (rawX !== null && rawY !== null) ? Math.sqrt(rawX * rawX + rawY * rawY) : null;

  const rawDisp = pt.displacement || raw.displacement || {};
  const finalXDisp = parseNum(rawDisp.xDisplacement_mm ?? pt.xDisplacement_mm ?? pt.xDisplacement ?? pt.xDisp);
  const finalYDisp = parseNum(rawDisp.yDisplacement_mm ?? pt.yDisplacement_mm ?? pt.yDisplacement ?? pt.yDisp);
  const finalZDisp = parseNum(rawDisp.zDisplacement_mm ?? pt.zDisplacement_mm ?? pt.zDisplacement ?? pt.zDisp);
  const devTotDisp = parseNum(rawDisp.totalDisplacement_mm ?? pt.totalDisplacement_mm ?? pt.totalDisplacement ?? pt.totalDisp);
  const finalTotalDisp = devTotDisp !== null
    ? devTotDisp
    : (finalXDisp !== null && finalYDisp !== null
        ? Math.sqrt(finalXDisp * finalXDisp + finalYDisp * finalYDisp + (finalZDisp || 0) * (finalZDisp || 0))
        : null);

  const sensors = extracted || {};
  const axG = sensors.axG ?? parseNum(pt.axG ?? pt.ax);
  const ayG = sensors.ayG ?? parseNum(pt.ayG ?? pt.ay);
  const azG = sensors.azG ?? parseNum(pt.azG ?? pt.az);
  const accMag = sensors.accMag ?? parseNum(pt.accMag);
  const vibRMS = sensors.vibRMS ?? parseNum(pt.vibRMS ?? pt.vibrationRMS);
  const vibPeak = sensors.vibPeak ?? parseNum(pt.vibPeak ?? pt.vibrationPeak);
  let temperature = parseNum(sensors.temperature ?? pt.temp ?? pt.temperature ?? raw.environment?.temperature);
  if (temperature === null) {
    const sensorArr = Array.isArray(pt.sensors) ? pt.sensors : (Array.isArray(raw.sensors) ? raw.sensors : []);
    const temps = sensorArr.map(s => parseNum(s?.temperature)).filter(t => t !== null);
    if (temps.length > 0) {
      temperature = Math.round((temps.reduce((a, b) => a + b, 0) / temps.length) * 10) / 10;
    }
  }

  const batteryVoltage = raw.power?.batteryVoltage ?? pt.batteryVoltage ?? raw.batteryVoltage ?? null;
  let batteryPercentage = parsePctNum(
    pt.batteryPercentage ?? raw.batteryPercentage ?? raw.battery_percentage ?? raw.batteryPercent ??
    raw.power?.batteryPercentage ?? raw.power?.percentage ?? raw.battery ?? pt.battery,
    true
  );
  if (batteryPercentage === null && batteryVoltage !== null && !isNaN(parseFloat(batteryVoltage))) {
    batteryPercentage = Math.min(100, Math.max(0, Math.round((parseFloat(batteryVoltage) / 13.0) * 1000) / 10));
  }

  const csq = raw.network?.csq ?? pt.csq ?? raw.csq ?? null;
  let towerPercentage = parsePctNum(
    pt.towerPercentage ?? raw.towerPercentage ?? raw.tower_percentage ?? raw.towerPercent ?? raw.tower ??
    raw.signalPercentage ?? raw.signal_percentage ?? raw.network?.towerPercentage ?? raw.network?.signalPercentage ??
    raw.network?.percentage ?? raw.signalStrength ?? pt.signalStrength ?? pt.signal,
    false
  );
  if (towerPercentage === null && csq !== null && !isNaN(parseFloat(csq)) && Number(csq) !== 99) {
    towerPercentage = Math.min(100, Math.max(0, Math.round((parseFloat(csq) / 31.0) * 1000) / 10));
  }

  const siteId = firstNonEmptyStr(pt.siteId, raw.site_id, raw.siteId, raw.Site_ID);
  const siteName = firstNonEmptyStr(pt.siteName, raw.Site_NAME, raw.siteName, raw.site_name);
  const siteType = firstNonEmptyStr(pt.siteType, raw.Site_TYPE, raw.siteType, raw.site_type);

  return {
    time: new Date(pt.timestamp || pt.time).toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }),
    timestamp: new Date(pt.timestamp || pt.time).toISOString(),
    deviceId: pt.deviceId || deviceIdFallback,
    presentX: rawX,
    presentY: rawY,
    presentZ: rawZ,
    presentRoll: rawX,
    presentPitch: rawY,
    presentYaw: rawZ,
    xTilt: rawX,
    tiltX: rawX,
    roll: rawX,
    yTilt: rawY,
    tiltY: rawY,
    pitch: rawY,
    zTilt: rawZ,
    tiltZ: rawZ,
    yaw: rawZ,
    resultantTilt: calcRes,
    presentResultant: calcRes,
    deltaThetaX: rawX,
    deltaThetaY: rawY,
    deltaThetaZ: rawZ,
    deltaX: rawX,
    deltaY: rawY,
    deltaZ: rawZ,
    refX,
    refY,
    refZ,
    hasReferenceZero,
    xDisp: finalXDisp,
    yDisp: finalYDisp,
    zDisp: finalZDisp,
    totalDisp: finalTotalDisp,
    xDisplacement_mm: finalXDisp,
    yDisplacement_mm: finalYDisp,
    zDisplacement_mm: finalZDisp,
    totalDisplacement_mm: finalTotalDisp,
    xDisplacement: finalXDisp,
    yDisplacement: finalYDisp,
    zDisplacement: finalZDisp,
    totalDisplacement: finalTotalDisp,
    axG,
    ayG,
    azG,
    accMag: accMag !== null && !isNaN(accMag) ? Number(accMag.toFixed(4)) : null,
    ax: axG,
    ay: ayG,
    az: azG,
    gx: sensors.gxDps ?? parseNum(pt.gx),
    gy: sensors.gyDps ?? parseNum(pt.gy),
    gz: sensors.gzDps ?? parseNum(pt.gz),
    vibRMS: vibRMS !== null && !isNaN(vibRMS) ? Number(vibRMS.toFixed(4)) : null,
    vibPeak: vibPeak !== null && !isNaN(vibPeak) ? Number(vibPeak.toFixed(4)) : null,
    temperature,
    temp: temperature,
    acceleration: pt.acceleration || raw.acceleration || null,
    accelerationCurrent: pt.accelerationCurrent || raw.accelerationCurrent || null,
    accelerationReference: pt.accelerationReference || raw.accelerationReference || null,
    accelerationDelta: pt.accelerationDelta || raw.accelerationDelta || null,
    gyroscope: pt.gyroscope || raw.gyroscope || null,
    tilt: pt.tilt || raw.tilt || null,
    displacement: pt.displacement || raw.displacement || null,
    angleReference: pt.angleReference || raw.angleReference || null,
    angleCurrent: pt.angleCurrent || raw.angleCurrent || null,
    angleDelta: pt.angleDelta || raw.angleDelta || null,
    vibration: pt.vibration || raw.vibration || null,
    environment: pt.environment || raw.environment || null,
    power: pt.power || raw.power || null,
    network: pt.network || raw.network || null,
    calibration: pt.calibration || raw.calibration || null,
    rockfallAlarm: pt.rockfallAlarm || raw.rockfallAlarm || null,
    motionEvent: pt.motionEvent || raw.motionEvent || null,
    monitoringSettings: pt.monitoringSettings || raw.monitoringSettings || null,
    units: pt.units || raw.units || null,
    sensors: pt.sensors || raw.sensors || null,
    sensorPackets: pt.sensorPackets || raw.sensorPackets || null,
    channels: pt.channels || raw.channels || null,
    rawPayload: pt.rawPayload || raw || null,
    rockfallDeltaPeak: pt.rockfallDeltaPeak ?? raw.accelerationDelta?.peak ?? null,
    touchVibrationPeak: pt.touchVibrationPeak ?? raw.vibration?.vibrationPeak ?? null,
    vibrationPeak: vibPeak !== null && !isNaN(vibPeak) ? Number(vibPeak.toFixed(4)) : (pt.touchVibrationPeak ?? raw.vibration?.vibrationPeak ?? null),
    vibrationRMS: vibRMS !== null && !isNaN(vibRMS) ? Number(vibRMS.toFixed(4)) : (raw.vibration?.vibrationRMS ?? null),
    motionClassification: pt.motionClassification ?? raw.motionEvent?.classification ?? 'STABLE',
    alarmActive: Boolean(pt.alarmActive ?? raw.rockfallAlarm?.active ?? false),
    eventPending: Boolean(pt.eventPending ?? raw.motionEvent?.pending ?? false),
    sampleUptimeMs: pt.sampleUptimeMs ?? raw.sampleUptimeMs ?? null,
    siteId,
    siteName,
    siteType,
    batteryPercentage,
    towerPercentage,
    battery: batteryPercentage !== null ? `${Math.round(batteryPercentage)}%` : (batteryVoltage !== null ? `${batteryVoltage} V` : null),
    batteryVoltage,
    csq,
    signalStrength: towerPercentage !== null ? `${Math.round(towerPercentage)}%` : (csq !== null ? `${csq} CSQ` : null),
    signal: towerPercentage !== null ? `${Math.round(towerPercentage)}%` : (csq !== null ? `${csq} CSQ` : null),
  };
};

export async function getDeviceTelemetryController(req, reply) {
  const { deviceId } = req.params;
  const { fromDate, toDate, range } = req.query || {};

  let startDate = null;
  let stopDate = null;
  try {
    if (fromDate) {
      startDate = (typeof fromDate === 'string' && fromDate.length === 10)
        ? new Date(`${fromDate}T00:00:00+05:30`)
        : new Date(fromDate);
    }
    if (toDate) {
      stopDate = (typeof toDate === 'string' && toDate.length === 10)
        ? new Date(`${toDate}T23:59:59.999+05:30`)
        : new Date(toDate);
    }
  } catch (_) {}

  let devRecord = null;
  try {
    devRecord = await findDeviceByIdCaseInsensitive(deviceId);
  } catch (_) {}
  const queryDeviceId = devRecord?.deviceCode || deviceId;

  if (range && String(range).toLowerCase() !== 'custom') {
    let refDate = null;
    try {
      const latestRec = await findLatestTelemetryRecord(queryDeviceId);
      if (latestRec?.timestamp) {
        const recDate = new Date(latestRec.timestamp);
        if (!isNaN(recDate.getTime())) refDate = recDate;
      } else if (devRecord?.lastSeen) {
        const lsDate = new Date(devRecord.lastSeen);
        if (!isNaN(lsDate.getTime())) refDate = lsDate;
      }
    } catch (_) {}

    const rLower = String(range).toLowerCase();
    if (rLower === 'all') {
      startDate = null;
      stopDate = null;
    } else {
      let durationMs = 24 * 60 * 60 * 1000;
      if (rLower === '1h') durationMs = 60 * 60 * 1000;
      else if (rLower === '6h') durationMs = 6 * 60 * 60 * 1000;
      else if (rLower === '12h') durationMs = 12 * 60 * 60 * 1000;
      else if (rLower === '7d' || rLower === '1w') durationMs = 7 * 24 * 60 * 60 * 1000;
      else if (rLower === '30d' || rLower === '1m') durationMs = 30 * 24 * 60 * 60 * 1000;

      const anchorTime = (refDate && !isNaN(refDate.getTime())) ? refDate.getTime() : Date.now();
      startDate = new Date(anchorTime - durationMs);
      stopDate = null;
    }
  }

  const hasReferenceZero = Boolean(devRecord?.hasReferenceZero || devRecord?.calibrate);
  const devCalibration = {
    hasReferenceZero,
    refX: hasReferenceZero ? (parseFloat(devRecord?.refThetaX ?? 0.0) || 0.0) : 0.0,
    refY: hasReferenceZero ? (parseFloat(devRecord?.refThetaY ?? 0.0) || 0.0) : 0.0,
    refZ: hasReferenceZero ? (parseFloat(devRecord?.refThetaZ ?? 0.0) || 0.0) : 0.0,
  };

  try {
    const dbRecords = await findTelemetryHistory(queryDeviceId, startDate, stopDate, 2000);
    if (dbRecords && dbRecords.length > 0) {
      dbRecords.reverse();
      const history = dbRecords.map(r => formatPoint({
        ...r,
        timestamp: new Date(r.timestamp).toISOString(),
      }, extractFromRecord(r), queryDeviceId, devCalibration));

      const latestDbRec = await findLatestTelemetryRecord(queryDeviceId).catch(() => null);
      const latestPoint = latestDbRec
        ? formatPoint({ ...latestDbRec, timestamp: new Date(latestDbRec.timestamp).toISOString() }, extractFromRecord(latestDbRec), queryDeviceId, devCalibration)
        : history[history.length - 1];

      return reply.send({
        statusCode: 200,
        deviceId: queryDeviceId,
        source: 'TimescaleDB (Drizzle ORM)',
        totalPoints: history.length,
        history,
        latest: latestPoint,
      });
    }
  } catch (err) {
    req.log?.warn({ err }, '[Telemetry] Drizzle query error: ' + (err?.message || err));
  }

  const memList =
    inMemoryTelemetryStore.get(queryDeviceId) ||
    inMemoryTelemetryStore.get(queryDeviceId.toUpperCase()) ||
    inMemoryTelemetryStore.get(queryDeviceId.toLowerCase()) ||
    inMemoryTelemetryStore.get(deviceId) ||
    inMemoryTelemetryStore.get(deviceId.toUpperCase()) ||
    inMemoryTelemetryStore.get(deviceId.toLowerCase()) ||
    [];
  if (memList.length > 0) {
    const filteredMem = memList.filter(pt => {
      const t = new Date(pt.timestamp).getTime();
      if (startDate && !isNaN(startDate.getTime()) && t < startDate.getTime()) return false;
      if (stopDate && !isNaN(stopDate.getTime()) && t > stopDate.getTime()) return false;
      return true;
    });
    const listToUse = filteredMem.length > 0 ? filteredMem : memList.slice(-1);
    const history = listToUse.map(pt => formatPoint(pt, {}, queryDeviceId, devCalibration));
    return reply.send({
      statusCode: 200,
      deviceId: queryDeviceId,
      source: 'InMemory Cache',
      totalPoints: history.length,
      history,
      latest: history[history.length - 1] || null,
    });
  }

  let latestPoint = null;
  try {
    const latestDbRec = await findLatestTelemetryRecord(queryDeviceId);
    if (latestDbRec) {
      latestPoint = formatPoint({ ...latestDbRec, timestamp: new Date(latestDbRec.timestamp).toISOString() }, extractFromRecord(latestDbRec), queryDeviceId, devCalibration);
    }
  } catch (_) {}

  return reply.send({
    statusCode: 200,
    deviceId,
    source: 'TimescaleDB (Drizzle ORM)',
    totalPoints: latestPoint ? 1 : 0,
    history: latestPoint ? [latestPoint] : [],
    latest: latestPoint,
  });
}

export async function getLatestDeviceTelemetryController(req, reply) {
  const { deviceId } = req.params;
  try {
    const devRecord = await findDeviceByIdCaseInsensitive(deviceId);
    const queryDeviceId = devRecord?.deviceCode || deviceId;
    const hasReferenceZero = Boolean(devRecord?.hasReferenceZero || devRecord?.calibrate);
    const refX = hasReferenceZero ? (parseFloat(devRecord?.refThetaX ?? 0.0) || 0.0) : 0.0;
    const refY = hasReferenceZero ? (parseFloat(devRecord?.refThetaY ?? 0.0) || 0.0) : 0.0;
    const refZ = hasReferenceZero ? (parseFloat(devRecord?.refThetaZ ?? 0.0) || 0.0) : 0.0;

    const latestDbRec = await findLatestTelemetryRecord(queryDeviceId);
    if (!latestDbRec) {
      return reply.send({ statusCode: 200, deviceId: queryDeviceId, latest: null });
    }

    const formatted = formatPoint(
      { ...latestDbRec, timestamp: new Date(latestDbRec.timestamp).toISOString() },
      extractFromRecord(latestDbRec),
      queryDeviceId,
      { hasReferenceZero, refX, refY, refZ }
    );

    return reply.send({
      statusCode: 200,
      deviceId: queryDeviceId,
      latest: formatted,
    });
  } catch (err) {
    return reply.status(500).send({ statusCode: 500, error: 'Internal Server Error', message: err.message });
  }
}

export async function getSensorTelemetryController(req, reply) {
  const { instrumentId } = req.params;
  const { fromDate, toDate, limit = 1000 } = req.query || {};
  const maxRows = Math.max(1, Math.min(5000, parseInt(limit, 10) || 1000));

  let startDate = null;
  let stopDate = null;
  try {
    if (fromDate) startDate = new Date(fromDate);
    if (toDate) stopDate = new Date(toDate);
  } catch (_) {}

  try {
    const instRecord = await findInstrumentByIdCaseInsensitive(instrumentId).catch(() => null);
    const queryInstrumentId = instRecord?.instrumentCode || instrumentId;
    const rawHistory = await findSensorReadingsHistory(queryInstrumentId, startDate, stopDate, maxRows);
    const history = rawHistory.map((row) => ({
      ...extractDynamicParameters(row, true),
      ...row,
    }));
    return reply.send({
      statusCode: 200,
      instrumentId,
      source: 'TimescaleDB (Drizzle ORM)',
      totalPoints: history.length,
      history,
      latest: history.length > 0 ? history[history.length - 1] : null,
    });
  } catch (err) {
    req.log?.warn({ err }, '[Sensor Telemetry] Drizzle query notice: ' + (err?.message || err));
    return reply.send({
      statusCode: 200,
      instrumentId,
      source: 'TimescaleDB (Drizzle ORM)',
      totalPoints: 0,
      history: [],
      latest: null,
    });
  }
}

export async function queryDynamicTelemetryController(req, reply) {
  const input = { ...(req.query || {}), ...(req.body && typeof req.body === 'object' ? req.body : {}) };
  const config = Array.isArray(input.config) ? input.config : [];

  if (config.length === 0) {
    return reply.status(400).send({
      statusCode: 400,
      error: 'Bad Request',
      message: 'Provide a non-empty config array with { label, devID, sensorId, operator, precision }.',
    });
  }

  try {
    const result = await executeDynamicTelemetryQuery(input, req.user || null);
    return reply.send(result);
  } catch (err) {
    req.log?.error({ err }, '[Dynamic Telemetry Query] Error');
    return reply.status(500).send({
      statusCode: 500,
      error: 'Internal Server Error',
      message: err.message || 'Failed to execute dynamic telemetry query.',
    });
  }
}

export async function getDynamicParametersController(req, reply) {
  const q = req.query || {};
  const deviceIds = normalizeIdList(q.deviceId || q.devID, q.deviceIds);
  const sensorIds = normalizeIdList(q.sensorId || q.instrumentId, q.sensorIds || q.instrumentIds);

  if (deviceIds.length === 0 && sensorIds.length === 0) {
    return reply.status(400).send({
      statusCode: 400,
      error: 'Bad Request',
      message: 'Provide at least one deviceId/deviceIds or sensorId/sensorIds.',
    });
  }

  try {
    const availableParameters = await discoverDynamicParameters(deviceIds, sensorIds, req.user || null);
    return reply.send({
      success: true,
      requested: { deviceIds, sensorIds },
      availableParameters,
    });
  } catch (err) {
    return reply.status(500).send({
      statusCode: 500,
      error: 'Internal Server Error',
      message: err.message || 'Failed to discover dynamic parameters.',
    });
  }
}

