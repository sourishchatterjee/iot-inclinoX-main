import { enqueueEmailJob, enqueueSmsJob, getQueueStats } from '../config/valkey.js';
import {
  findAlerts,
  findNotificationLogs,
  saveAlertToTimescale,
  updateAlertStateById,
} from '../models/alert.model.js';

export async function healthController(req, reply) {
  const queue = await getQueueStats();
  return reply.send({
    status: 'OK',
    service: 'service_notification (Fastify MVC + Drizzle ORM + Valkey Queue)',
    queue,
    timestamp: new Date().toISOString(),
  });
}

export async function listAlertsController(req, reply) {
  const { deviceId, state, severity, limit } = req.query || {};
  const rows = await findAlerts({ deviceId, state, severity, limit });
  return reply.send({ success: true, count: rows.length, alerts: rows });
}

export async function createAlertController(req, reply) {
  const body = req.body || {};
  if (!body.alertId || !body.deviceId) {
    return reply.status(400).send({ success: false, message: 'alertId and deviceId are required.' });
  }
  const saved = await saveAlertToTimescale(body);
  return reply.status(201).send({ success: true, alert: saved });
}

export async function updateAlertStateController(req, reply) {
  const { alertId } = req.params;
  const { state, operator } = req.body || {};
  if (!state) {
    return reply.status(400).send({ success: false, message: 'state is required (ACKNOWLEDGED | RESOLVED).' });
  }
  const updated = await updateAlertStateById(alertId, String(state).toUpperCase(), operator || 'operator');
  return reply.send({ success: true, updated });
}

export async function listNotificationLogsController(req, reply) {
  const { alertId, deviceId, channel, limit } = req.query || {};
  const logs = await findNotificationLogs({ alertId, deviceId, channel, limit });
  return reply.send({ success: true, count: logs.length, logs });
}

export async function enqueueNotificationController(req, reply) {
  const body = req.body || {};
  const channels = Array.isArray(body.channels) && body.channels.length > 0 ? body.channels : ['email'];
  const queued = [];

  for (const ch of channels) {
    const c = String(ch).toLowerCase();
    const job = {
      alertId: body.alertId || `MANUAL-${Date.now()}`,
      deviceId: body.deviceId || 'SYSTEM',
      severity: body.severity || 'Moderate',
      priority: body.priority || 'P3',
      title: body.title || 'System Notification',
      message: body.message || '',
      recipient: body.recipient || null,
      timestamp: new Date().toISOString(),
    };
    if (c === 'email') {
      await enqueueEmailJob(job);
      queued.push('email');
    } else if (c === 'sms') {
      await enqueueSmsJob(job);
      queued.push('sms');
    }
  }

  return reply.status(202).send({ success: true, queuedChannels: queued });
}

export async function queueStatsController(req, reply) {
  const stats = await getQueueStats();
  return reply.send({ success: true, ...stats });
}

