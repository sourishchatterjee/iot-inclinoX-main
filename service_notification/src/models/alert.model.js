import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../config/drizzle.js';
import { alerts, notificationLogs } from '../db/schema.js';

export async function saveAlertToTimescale(alertEvent) {
  if (!alertEvent?.alertId || !alertEvent?.deviceId) return null;
  const ts = alertEvent.timestamp ? new Date(alertEvent.timestamp) : new Date();
  const safeTs = !Number.isNaN(ts.getTime()) ? ts : new Date();

  const row = {
    alertId: String(alertEvent.alertId),
    eventType: alertEvent.eventType || 'ALERT_GENERATED',
    deviceId: String(alertEvent.deviceId),
    groupKey: alertEvent.groupKey || null,
    groupSize: Number.isInteger(alertEvent.groupSize) ? alertEvent.groupSize : 1,
    severity: alertEvent.severity || 'Moderate',
    priority: alertEvent.priority || 'P3',
    state: alertEvent.state || 'OPEN',
    riskScore: typeof alertEvent.riskScore === 'number' ? alertEvent.riskScore : 0,
    title: alertEvent.title || `[${alertEvent.deviceId}] Alert`,
    message: alertEvent.message || '',
    recommendedAction: alertEvent.recommendedAction || null,
    evidence: alertEvent.evidence || [],
    escalated: Boolean(alertEvent.escalated),
    deduplicated: Boolean(alertEvent.deduplicated),
    acknowledgedBy: alertEvent.acknowledgedBy || null,
    acknowledgedAt: alertEvent.acknowledgedAt ? new Date(alertEvent.acknowledgedAt) : null,
    resolvedAt: alertEvent.state === 'RESOLVED' ? safeTs : null,
    auditHistory: alertEvent.auditHistory || [],
    steps: alertEvent.steps || [],
    timestamp: safeTs,
  };

  await db
    .insert(alerts)
    .values(row)
    .onConflictDoUpdate({
      target: [alerts.alertId, alerts.timestamp],
      set: {
        state: row.state,
        severity: row.severity,
        priority: row.priority,
        riskScore: row.riskScore,
        escalated: row.escalated,
        acknowledgedBy: row.acknowledgedBy,
        acknowledgedAt: row.acknowledgedAt,
        resolvedAt: row.resolvedAt,
        auditHistory: row.auditHistory,
      },
    });

  return row;
}

export async function findAlerts({ deviceId, state, severity, limit = 100 } = {}) {
  const conditions = [];
  if (deviceId) conditions.push(sql`LOWER(${alerts.deviceId}) = LOWER(${deviceId})`);
  if (state) conditions.push(sql`UPPER(${alerts.state}) = UPPER(${state})`);
  if (severity) conditions.push(sql`LOWER(${alerts.severity}) = LOWER(${severity})`);

  const maxRows = Math.max(1, Math.min(1000, parseInt(limit, 10) || 100));
  const query = db.select().from(alerts);
  if (conditions.length > 0) {
    return query.where(and(...conditions)).orderBy(desc(alerts.timestamp)).limit(maxRows);
  }
  return query.orderBy(desc(alerts.timestamp)).limit(maxRows);
}

export async function updateAlertStateById(alertId, state, operator = 'operator') {
  const now = new Date();
  const patch = { state };
  if (state === 'ACKNOWLEDGED') {
    patch.acknowledgedBy = operator;
    patch.acknowledgedAt = now;
  } else if (state === 'RESOLVED') {
    patch.resolvedAt = now;
  }
  return db.update(alerts).set(patch).where(eq(alerts.alertId, alertId)).returning();
}

export async function saveNotificationLog(entry) {
  const ts = entry.timestamp ? new Date(entry.timestamp) : new Date();
  const safeTs = !Number.isNaN(ts.getTime()) ? ts : new Date();

  const row = {
    alertId: String(entry.alertId || 'MANUAL'),
    deviceId: String(entry.deviceId || 'UNKNOWN'),
    channel: String(entry.channel || 'email'),
    recipient: entry.recipient || null,
    severity: entry.severity || null,
    priority: entry.priority || null,
    title: entry.title || null,
    message: entry.message || null,
    status: entry.status || 'QUEUED',
    providerResponse: entry.providerResponse || null,
    errorMessage: entry.errorMessage || null,
    timestamp: safeTs,
  };

  await db.insert(notificationLogs).values(row);
  return row;
}

export async function findNotificationLogs({ alertId, deviceId, channel, limit = 100 } = {}) {
  const conditions = [];
  if (alertId) conditions.push(eq(notificationLogs.alertId, alertId));
  if (deviceId) conditions.push(sql`LOWER(${notificationLogs.deviceId}) = LOWER(${deviceId})`);
  if (channel) conditions.push(sql`LOWER(${notificationLogs.channel}) = LOWER(${channel})`);

  const maxRows = Math.max(1, Math.min(1000, parseInt(limit, 10) || 100));
  const query = db.select().from(notificationLogs);
  if (conditions.length > 0) {
    return query.where(and(...conditions)).orderBy(desc(notificationLogs.timestamp)).limit(maxRows);
  }
  return query.orderBy(desc(notificationLogs.timestamp)).limit(maxRows);
}

