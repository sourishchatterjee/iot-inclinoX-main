import Redis from 'ioredis';

const VALKEY_URL =
  process.env.VALKEY_URL ||
  process.env.REDIS_URL ||
  `redis://${process.env.VALKEY_HOST || 'localhost'}:${process.env.VALKEY_PORT || '6379'}`;

let client = null;
let isReady = false;

export async function initValkey() {
  if (client && isReady) return true;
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
    console.log(`✅ [stor_data] Valkey/Redis connected (${VALKEY_URL})`);
  });
  client.on('error', () => {
    isReady = false;
  });
  try {
    await client.connect();
    await client.ping();
    isReady = true;
    return true;
  } catch (err) {
    console.warn(`⚠️ [stor_data] Valkey/Redis unavailable (${VALKEY_URL}):`, err.message);
    return false;
  }
}

async function getJson(key) {
  if (!client || !isReady) return null;
  try {
    const raw = await client.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

export async function getDeviceMetadataFromValkey(deviceId) {
  if (!deviceId) return null;
  return getJson(`meta:device:${String(deviceId).trim()}`);
}

export async function getSensorMetadataFromValkey(instrumentId) {
  if (!instrumentId) return null;
  return getJson(`meta:sensor:${String(instrumentId).trim()}`);
}

export async function getGatewayChannelsFromValkey(deviceId) {
  if (!deviceId) return [];
  const list = await getJson(`meta:gateway:channels:${String(deviceId).trim()}`);
  return Array.isArray(list) ? list : [];
}

export async function closeValkey() {
  if (client) {
    await client.quit().catch(() => {});
  }
}

