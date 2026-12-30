import { extractDynamicParameters } from '../modules/telemetry/telemetry.dynamic.js';

/**
 * In-Memory Telemetry Cache Store (Backend no longer writes telemetry to PostgreSQL/TimescaleDB;
 * all telemetry persistence is handled by service_stor_data).
 */
export const inMemoryTelemetryStore = new Map();

export async function saveTelemetryRecord(deviceId, data = {}, rawPayload = {}) {
  const cleanRawPayload = typeof rawPayload === 'object' && rawPayload !== null ? rawPayload : { raw: rawPayload };
  const validTimestamp = data.timestamp ? new Date(data.timestamp) : new Date();
  const safeTimestamp = !isNaN(validTimestamp.getTime()) ? validTimestamp : new Date();
  const isoTimestamp = safeTimestamp.toISOString();

  const dynamicParams = extractDynamicParameters(
    { ...cleanRawPayload, ...data, rawPayload: cleanRawPayload },
    false
  );

  if (!inMemoryTelemetryStore.has(deviceId)) {
    inMemoryTelemetryStore.set(deviceId, []);
  }

  const deviceHistory = inMemoryTelemetryStore.get(deviceId);
  const cachedPoint = {
    time: safeTimestamp.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }),
    timestamp: isoTimestamp,
    deviceId,
    ...dynamicParams,
    ...data,
    rawPayload: cleanRawPayload,
  };

  deviceHistory.push(cachedPoint);
  if (deviceHistory.length > 500) {
    deviceHistory.shift();
  }

  if (typeof global !== 'undefined' && global.__invalidateDevicesCache) {
    global.__invalidateDevicesCache();
  }

  return true;
}
