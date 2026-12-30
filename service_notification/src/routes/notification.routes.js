import {
  createAlertController,
  enqueueNotificationController,
  healthController,
  listAlertsController,
  listNotificationLogsController,
  queueStatsController,
  updateAlertStateController,
} from '../controllers/notification.controller.js';

export async function notificationRoutes(fastify) {
  fastify.get('/health', healthController);
  fastify.get('/api/notifications/alerts', listAlertsController);
  fastify.post('/api/notifications/alerts', createAlertController);
  fastify.patch('/api/notifications/alerts/:alertId/state', updateAlertStateController);
  fastify.get('/api/notifications/logs', listNotificationLogsController);
  fastify.get('/api/notifications/queue', queueStatsController);
  fastify.post('/api/notifications/send', enqueueNotificationController);
}

