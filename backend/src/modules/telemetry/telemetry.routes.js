import { authenticate } from '../../middleware/authMiddleware.js';
import {
  getDeviceTelemetryController,
  getDynamicParametersController,
  getLatestDeviceTelemetryController,
  getSensorTelemetryController,
  queryDynamicTelemetryController,
} from './telemetry.controller.js';

export async function telemetryRoutes(fastify) {
  // Unified Dynamic Telemetry Query & Parameter Discovery (Dashboard Map, Digital Twin, Device Dashboard)
  fastify.post('/api/telemetry/query', { preHandler: [authenticate(fastify)] }, queryDynamicTelemetryController);
  fastify.get('/api/telemetry/query', { preHandler: [authenticate(fastify)] }, queryDynamicTelemetryController);
  fastify.get('/api/telemetry/parameters', { preHandler: [authenticate(fastify)] }, getDynamicParametersController);

  // Legacy per-device / per-sensor endpoints
  fastify.get('/api/telemetry/:deviceId', { preHandler: [authenticate(fastify)] }, getDeviceTelemetryController);
  fastify.get('/api/telemetry/:deviceId/latest', { preHandler: [authenticate(fastify)] }, getLatestDeviceTelemetryController);
  fastify.get('/api/telemetry/sensor/:instrumentId', { preHandler: [authenticate(fastify)] }, getSensorTelemetryController);
  fastify.get('/api/sensors/:instrumentId/telemetry', { preHandler: [authenticate(fastify)] }, getSensorTelemetryController);
}
