import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import { connect, StringCodec } from 'nats';

import { initTimescaleAlertTables, pool } from './config/drizzle.js';
import { closeValkey, enqueueEmailJob, enqueueSmsJob, initValkey } from './config/valkey.js';
import { saveAlertToTimescale } from './models/alert.model.js';
import { notificationRoutes } from './routes/notification.routes.js';
import { startQueueWorker, stopQueueWorker } from './services/queueWorker.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const PORT = parseInt(process.env.PORT || '8097', 10);
const HOST = process.env.HOST || '0.0.0.0';
const NATS_URL = process.env.NATS_URL || 'nats://localhost:4222';
const NATS_ALERT_SUBJECT = process.env.NATS_ALERT_SUBJECT || 'alerts.generated.>';
const NATS_NOTIFY_SUBJECT = process.env.NATS_NOTIFY_SUBJECT || 'alerts.notifications.>';

const sc = StringCodec();

async function start() {
  await initTimescaleAlertTables();
  await initValkey();

  const fastify = Fastify({ logger: false });
  await fastify.register(cors, { origin: true });
  await fastify.register(notificationRoutes);

  // Connect to NATS for generated alerts & notification dispatch jobs
  const nc = await connect({
    servers: NATS_URL,
    name: 'service_notification-worker',
    reconnect: true,
    maxReconnectAttempts: -1,
    reconnectTimeWait: 3000,
  });

  const subAlerts = nc.subscribe(NATS_ALERT_SUBJECT);
  const subNotify = nc.subscribe(NATS_NOTIFY_SUBJECT);

  (async () => {
    for await (const msg of subAlerts) {
      try {
        const alertEvent = JSON.parse(sc.decode(msg.data));
        await saveAlertToTimescale(alertEvent);
      } catch (err) {
        console.warn(`⚠️ [service_notification] Alert store error on ${msg.subject}:`, err.message);
      }
    }
  })();

  (async () => {
    for await (const msg of subNotify) {
      try {
        const note = JSON.parse(sc.decode(msg.data));
        const channels = Array.isArray(note.channels) ? note.channels : ['email'];
        for (const ch of channels) {
          const c = String(ch).toLowerCase();
          if (c === 'email') await enqueueEmailJob(note);
          if (c === 'sms') await enqueueSmsJob(note);
        }
      } catch (err) {
        console.warn(`⚠️ [service_notification] Notification queue error on ${msg.subject}:`, err.message);
      }
    }
  })();

  console.log(`✅ [service_notification] Subscribed to NATS "${NATS_ALERT_SUBJECT}" & "${NATS_NOTIFY_SUBJECT}"`);

  startQueueWorker(2000);

  await fastify.listen({ port: PORT, host: HOST });
  console.log(`✅ [service_notification] Fastify MVC listening on http://${HOST}:${PORT}`);

  const shutdown = async () => {
    stopQueueWorker();
    await nc.drain().catch(() => {});
    await closeValkey();
    await fastify.close().catch(() => {});
    await pool.end().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('❌ [service_notification] Startup failed:', err.message);
  process.exit(1);
});

