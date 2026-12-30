import Redis from 'ioredis';
import { Device, Instrument, InstrumentCalibration, DataloggerChannel, Site, Structure } from '../models/index.js';

const VALKEY_URL =
  process.env.VALKEY_URL ||
  process.env.REDIS_URL ||
  `redis://${process.env.VALKEY_HOST || 'localhost'}:${process.env.VALKEY_PORT || '6379'}`;

let client = null;
let isReady = false;

export function getValkeyClient() {
  if (client) return client;
  client = new Redis(VALKEY_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    retryStrategy(times) {
      return Math.min(times * 2000, 15000);
    },
  });

  client.on('ready', () => {
    isReady = true;
    console.log(`✅ Valkey/Redis connected (${VALKEY_URL})`);
  });

  client.on('error', () => {
    isReady = false;
  });

  client.on('close', () => {
    isReady = false;
  });

  return client;
}

export async function initValkeyClient() {
  try {
    const c = getValkeyClient();
    if (c.status === 'wait') {
      await c.connect();
    }
    if (!isReady) {
      await c.ping();
      isReady = true;
    }
    return isReady;
  } catch (err) {
    console.warn('ℹ️ Valkey/Redis unavailable (continuing without cache):', err.message);
    return false;
  }
}

async function setJson(key, value, ttlSeconds = 0) {
  if (!isReady || !client) return false;
  try {
    const str = JSON.stringify(value);
    if (ttlSeconds > 0) {
      await client.set(key, str, 'EX', ttlSeconds);
    } else {
      await client.set(key, str);
    }
    return true;
  } catch (_) {
    return false;
  }
}

async function getJson(key) {
  if (!isReady || !client) return null;
  try {
    const raw = await client.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

async function delKey(key) {
  if (!isReady || !client) return false;
  try {
    await client.del(key);
    return true;
  } catch (_) {
    return false;
  }
}

// ── Device Metadata ──────────────────────────────────────────────────────────
export async function setDeviceMetadata(device) {
  if (!device?.id && !device?.deviceCode) return false;
  const plain = typeof device.toJSON === 'function' ? device.toJSON() : device;
  const keyId = String(plain.deviceCode || plain.id);
  const payload = {
    id: plain.id,
    deviceCode: keyId,
    name: plain.name || keyId,
    sensorType: plain.sensorType || plain.instrumentType || plain.deviceModel || plain.category || null,
    category: plain.category || null,
    deviceModel: plain.deviceModel || null,
    organizationId: plain.organizationId ?? null,
    projectId: plain.projectId ?? null,
    siteId: plain.siteId ?? null,
    structureId: plain.structureId ?? null,
    macAddress: plain.macAddress || null,
    latitude: plain.latitude ?? null,
    longitude: plain.longitude ?? null,
    status: plain.status || 'ONLINE',
    sleep_count: plain.sleep_count ?? 60,
    wake_count: plain.wake_count ?? 30,
    calibrate: Boolean(plain.calibrate),
    hasReferenceZero: Boolean(plain.hasReferenceZero),
    gaugeLength_mm: plain.gaugeLength_mm ?? 1000,
    refThetaX: plain.refThetaX ?? 0,
    refThetaY: plain.refThetaY ?? 0,
    refThetaZ: plain.refThetaZ ?? 0,
    updatedAt: new Date().toISOString(),
  };
  if (plain.id && String(plain.id) !== keyId) {
    await setJson(`meta:device:${String(plain.id)}`, payload);
  }
  return setJson(`meta:device:${keyId}`, payload);
}

export async function getDeviceMetadata(deviceId) {
  if (!deviceId) return null;
  return getJson(`meta:device:${String(deviceId)}`);
}

export async function deleteDeviceMetadata(deviceId) {
  if (!deviceId) return false;
  return delKey(`meta:device:${String(deviceId)}`);
}

// ── Sensor / Instrument Metadata ─────────────────────────────────────────────
export async function setSensorMetadata(instrument) {
  if (!instrument?.id && !instrument?.instrumentCode) return false;
  const plain = typeof instrument.toJSON === 'function' ? instrument.toJSON() : instrument;
  const cal = plain.calibration || null;
  const keyId = String(plain.instrumentCode || plain.id);
  const payload = {
    id: plain.id,
    instrumentCode: keyId,
    name: plain.name || keyId,
    instrumentType: plain.instrumentType || plain.sensorType || null,
    sensorType: plain.instrumentType || plain.sensorType || null,
    associatedDeviceId: plain.associatedDeviceId || plain.deviceId || null,
    deviceId: plain.associatedDeviceId || plain.deviceId || null,
    dataloggerId: plain.associatedDeviceId || plain.dataloggerId || null,
    organizationId: plain.organizationId ?? null,
    projectId: plain.projectId ?? null,
    siteId: plain.siteId ?? null,
    structureId: plain.structureId ?? null,
    latitude: plain.latitude ?? null,
    longitude: plain.longitude ?? null,
    thresholds: plain.thresholds || null,
    calibration: cal,
    lastUnit: plain.lastUnit || cal?.engineeringUnit || null,
    lastRawUnit: plain.lastRawUnit || cal?.rawUnit || null,
    status: plain.status || 'ACTIVE',
    updatedAt: new Date().toISOString(),
  };
  if (plain.id && String(plain.id) !== keyId) {
    await setJson(`meta:sensor:${String(plain.id)}`, payload);
  }
  return setJson(`meta:sensor:${keyId}`, payload);
}

export async function getSensorMetadata(instrumentId) {
  if (!instrumentId) return null;
  return getJson(`meta:sensor:${String(instrumentId)}`);
}

export async function deleteSensorMetadata(instrumentId) {
  if (!instrumentId) return false;
  return delKey(`meta:sensor:${String(instrumentId)}`);
}

// ── Gateway / Datalogger Metadata ────────────────────────────────────────────
export async function setGatewayMetadata(gatewayId, metadata = {}) {
  if (!gatewayId) return false;
  return setJson(`meta:gateway:${String(gatewayId)}`, {
    gatewayId: String(gatewayId),
    ...metadata,
    updatedAt: new Date().toISOString(),
  });
}

export async function getGatewayMetadata(gatewayId) {
  if (!gatewayId) return null;
  return getJson(`meta:gateway:${String(gatewayId)}`);
}

export async function setGatewayChannelsMetadata(dataloggerDeviceId, channels = []) {
  if (!dataloggerDeviceId) return false;
  return setJson(`meta:gateway:channels:${String(dataloggerDeviceId)}`, channels);
}

export async function getGatewayChannelsMetadata(dataloggerDeviceId) {
  if (!dataloggerDeviceId) return null;
  return getJson(`meta:gateway:channels:${String(dataloggerDeviceId)}`);
}

// ── Startup Bulk Sync (Devices, Sensors, Gateways/Channels) ──────────────────
export async function syncAllMetadataToValkey() {
  const connected = await initValkeyClient();
  if (!connected) return false;

  try {
    const [allDevices, allInstruments, allChannels] = await Promise.all([
      Device.findAll({ include: [Site, Structure] }).catch(() => []),
      Instrument.findAll({ include: [{ model: InstrumentCalibration, as: 'calibration' }] }).catch(() => []),
      DataloggerChannel.findAll({ raw: true }).catch(() => []),
    ]);

    for (const dev of allDevices) {
      await setDeviceMetadata(dev);
      const st = String(dev.category || dev.deviceModel || dev.sensorType || '').toLowerCase();
      if (st.includes('gateway') || st.includes('datalogger') || st.includes('relay')) {
        await setGatewayMetadata(dev.id, {
          name: dev.name,
          sensorType: dev.sensorType,
          siteId: dev.siteId,
          structureId: dev.structureId,
          organizationId: dev.organizationId,
          status: dev.status,
        });
      }
    }

    for (const inst of allInstruments) {
      await setSensorMetadata(inst);
    }

    const byGateway = new Map();
    for (const ch of allChannels) {
      const gwId = ch.dataloggerDeviceId;
      if (!gwId) continue;
      if (!byGateway.has(gwId)) byGateway.set(gwId, []);
      byGateway.get(gwId).push(ch);
    }
    for (const [gwId, channels] of byGateway.entries()) {
      await setGatewayChannelsMetadata(gwId, channels);
    }

    console.log(`✅ Valkey metadata synced (${allDevices.length} devices, ${allInstruments.length} sensors, ${byGateway.size} gateways).`);
    return true;
  } catch (err) {
    console.warn('⚠️ Valkey metadata sync notice:', err.message);
    return false;
  }
}

