import nodemailer from 'nodemailer';
import { popEmailJob, popSmsJob } from '../config/valkey.js';
import { saveNotificationLog } from '../models/alert.model.js';

let workerTimer = null;
let isProcessing = false;

function createTransporter() {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) return null;
  return nodemailer.createTransport({
    host,
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: String(process.env.SMTP_PORT) === '465',
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' }
      : undefined,
  });
}

async function processEmailJob(job) {
  const transporter = createTransporter();
  const recipient = job.recipient || process.env.ALERT_DEFAULT_EMAIL || 'damsafety@techavo.in';

  if (!transporter) {
    await saveNotificationLog({
      ...job,
      channel: 'email',
      recipient,
      status: 'SKIPPED',
      providerResponse: { reason: 'SMTP_HOST not configured' },
    });
    return;
  }

  try {
    const info = await transporter.sendMail({
      from: process.env.SMTP_FROM || 'alerts@techavo.in',
      to: recipient,
      subject: job.title || `[${job.priority || 'P2'}][${job.severity}] ${job.deviceId} Alert`,
      text: job.message || '',
    });
    await saveNotificationLog({
      ...job,
      channel: 'email',
      recipient,
      status: 'SENT',
      providerResponse: { messageId: info.messageId },
    });
  } catch (err) {
    await saveNotificationLog({
      ...job,
      channel: 'email',
      recipient,
      status: 'FAILED',
      errorMessage: err.message,
    });
  }
}

async function processSmsJob(job) {
  const webhookUrl = process.env.SMS_WEBHOOK_URL?.trim();
  const recipient = job.recipient || process.env.ALERT_DEFAULT_PHONE || '+910000000000';

  if (!webhookUrl) {
    await saveNotificationLog({
      ...job,
      channel: 'sms',
      recipient,
      status: 'SKIPPED',
      providerResponse: { reason: 'SMS_WEBHOOK_URL not configured' },
    });
    return;
  }

  try {
    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: recipient,
        deviceId: job.deviceId,
        alertId: job.alertId,
        severity: job.severity,
        priority: job.priority,
        message: job.message,
      }),
    });
    const text = await resp.text().catch(() => '');
    await saveNotificationLog({
      ...job,
      channel: 'sms',
      recipient,
      status: resp.ok ? 'SENT' : 'FAILED',
      providerResponse: { statusCode: resp.status, body: text },
    });
  } catch (err) {
    await saveNotificationLog({
      ...job,
      channel: 'sms',
      recipient,
      status: 'FAILED',
      errorMessage: err.message,
    });
  }
}

async function drainQueues() {
  if (isProcessing) return;
  isProcessing = true;
  try {
    let emailJob;
    while ((emailJob = await popEmailJob()) !== null) {
      await processEmailJob(emailJob);
    }
    let smsJob;
    while ((smsJob = await popSmsJob()) !== null) {
      await processSmsJob(smsJob);
    }
  } catch (err) {
    console.warn('⚠️ [service_notification] Queue worker error:', err.message);
  } finally {
    isProcessing = false;
  }
}

export function startQueueWorker(intervalMs = 2000) {
  if (workerTimer) return;
  workerTimer = setInterval(drainQueues, intervalMs);
  console.log(`✅ [service_notification] Valkey Email/SMS queue worker started (${intervalMs}ms poll).`);
}

export function stopQueueWorker() {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}

