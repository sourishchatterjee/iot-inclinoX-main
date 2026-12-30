import Redis from 'ioredis';

const VALKEY_URL =
  process.env.VALKEY_URL ||
  process.env.REDIS_URL ||
  `redis://${process.env.VALKEY_HOST || 'localhost'}:${process.env.VALKEY_PORT || '6379'}`;

export const EMAIL_QUEUE_KEY = 'queue:notifications:email';
export const SMS_QUEUE_KEY = 'queue:notifications:sms';

let client = null;
let isReady = false;

export async function initValkey() {
  if (client && isReady) return true;
  client = new Redis(VALKEY_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: true,
    retryStrategy(times) {
      return Math.min(times * 2000, 15000);
    },
  });
  client.on('ready', () => {
    isReady = true;
    console.log(`✅ [service_notification] Valkey/Redis connected (${VALKEY_URL})`);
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
    console.warn(`⚠️ [service_notification] Valkey/Redis unavailable (${VALKEY_URL}):`, err.message);
    return false;
  }
}

export async function enqueueEmailJob(job) {
  if (!client || !isReady) return false;
  await client.lpush(EMAIL_QUEUE_KEY, JSON.stringify(job));
  return true;
}

export async function enqueueSmsJob(job) {
  if (!client || !isReady) return false;
  await client.lpush(SMS_QUEUE_KEY, JSON.stringify(job));
  return true;
}

export async function popEmailJob() {
  if (!client || !isReady) return null;
  const raw = await client.rpop(EMAIL_QUEUE_KEY);
  return raw ? JSON.parse(raw) : null;
}

export async function popSmsJob() {
  if (!client || !isReady) return null;
  const raw = await client.rpop(SMS_QUEUE_KEY);
  return raw ? JSON.parse(raw) : null;
}

export async function getQueueStats() {
  if (!client || !isReady) return { emailQueued: 0, smsQueued: 0, connected: false };
  const [emailQueued, smsQueued] = await Promise.all([
    client.llen(EMAIL_QUEUE_KEY),
    client.llen(SMS_QUEUE_KEY),
  ]);
  return { emailQueued, smsQueued, connected: true };
}

export async function closeValkey() {
  if (client) {
    await client.quit().catch(() => {});
  }
}

