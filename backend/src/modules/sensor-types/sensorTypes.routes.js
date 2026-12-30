import { Op } from 'sequelize';
import { SensorType } from '../../models/index.js';
import { authenticate } from '../../middleware/authMiddleware.js';
import { DEFAULT_SENSOR_TYPES } from '../../constants/sensorTypes.js';

export async function sensorTypesRoutes(fastify) {
  await SensorType.sequelize?.query?.(
    'ALTER TABLE sensor_types ADD COLUMN IF NOT EXISTS "deviceCategory" VARCHAR(64);'
  ).catch(() => {});

  fastify.get('/api/sensor-types', { preHandler: [authenticate(fastify)] }, async (req, reply) => {
    try {
      const { activeOnly, search, deviceCategory } = req.query || {};
      const where = {};
      if (String(activeOnly) === 'true') {
        where.isActive = true;
      }
      if (deviceCategory && String(deviceCategory).trim() && String(deviceCategory).toUpperCase() !== 'ALL') {
        where.deviceCategory = String(deviceCategory).trim();
      }
      if (search && String(search).trim()) {
        const q = `%${String(search).trim()}%`;
        where[Op.or] = [
          { type: { [Op.iLike]: q } },
          { parameterName: { [Op.iLike]: q } },
          { unit: { [Op.iLike]: q } },
        ];
      }
      let sensorTypes = await SensorType.findAll({
        where,
        order: [['id', 'ASC']],
      });
      if ((!sensorTypes || sensorTypes.length === 0) && !search && !deviceCategory) {
        sensorTypes = DEFAULT_SENSOR_TYPES;
      }
      return reply.send({ statusCode: 200, sensorTypes });
    } catch (err) {
      return reply.status(500).send({ statusCode: 500, error: 'Internal Server Error', message: err.message });
    }
  });

  fastify.post('/api/sensor-types', { preHandler: [authenticate(fastify)] }, async (req, reply) => {
    try {
      if (req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ORG_ADMIN') {
        return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Only Administrators can manage sensor types.' });
      }
      const { type, deviceCategory, parameterName, unit, rawUnit, defaultWarning, defaultCritical, color, description, isActive } = req.body || {};
      if (!type || !String(type).trim()) {
        return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: 'Sensor type name is required.' });
      }
      const cleanType = String(type).trim();
      const existing = await SensorType.findOne({ where: { type: { [Op.iLike]: cleanType } } });
      if (existing) {
        return reply.status(409).send({ statusCode: 409, error: 'Conflict', message: `Sensor type "${cleanType}" already exists.` });
      }
      const created = await SensorType.create({
        type: cleanType,
        deviceCategory: deviceCategory ? String(deviceCategory).trim() : 'Datalogger',
        parameterName: parameterName ? String(parameterName).trim() : 'value',
        unit: unit ? String(unit).trim() : 'unit',
        rawUnit: rawUnit ? String(rawUnit).trim() : (unit ? String(unit).trim() : 'unit'),
        defaultWarning: defaultWarning !== undefined && defaultWarning !== '' ? Number(defaultWarning) : 10,
        defaultCritical: defaultCritical !== undefined && defaultCritical !== '' ? Number(defaultCritical) : 20,
        color: color || '#0284c7',
        description: description || null,
        isActive: isActive !== undefined ? Boolean(isActive) : true,
      });
      return reply.status(201).send({ statusCode: 201, sensorType: created });
    } catch (err) {
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
    }
  });

  fastify.put('/api/sensor-types/:id', { preHandler: [authenticate(fastify)] }, async (req, reply) => {
    try {
      if (req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ORG_ADMIN') {
        return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Only Administrators can manage sensor types.' });
      }
      const record = await SensorType.findByPk(req.params.id);
      if (!record) {
        return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: 'Sensor type not found.' });
      }
      const { type, deviceCategory, parameterName, unit, rawUnit, defaultWarning, defaultCritical, color, description, isActive } = req.body || {};
      await record.update({
        type: type !== undefined ? String(type).trim() : record.type,
        deviceCategory: deviceCategory !== undefined ? String(deviceCategory).trim() : record.deviceCategory,
        parameterName: parameterName !== undefined ? String(parameterName).trim() : record.parameterName,
        unit: unit !== undefined ? String(unit).trim() : record.unit,
        rawUnit: rawUnit !== undefined ? String(rawUnit).trim() : record.rawUnit,
        defaultWarning: defaultWarning !== undefined && defaultWarning !== '' ? Number(defaultWarning) : record.defaultWarning,
        defaultCritical: defaultCritical !== undefined && defaultCritical !== '' ? Number(defaultCritical) : record.defaultCritical,
        color: color !== undefined ? color : record.color,
        description: description !== undefined ? description : record.description,
        isActive: isActive !== undefined ? Boolean(isActive) : record.isActive,
      });
      return reply.send({ statusCode: 200, sensorType: record });
    } catch (err) {
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
    }
  });

  fastify.delete('/api/sensor-types/:id', { preHandler: [authenticate(fastify)] }, async (req, reply) => {
    try {
      if (req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ORG_ADMIN') {
        return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Only Administrators can manage sensor types.' });
      }
      const record = await SensorType.findByPk(req.params.id);
      if (!record) {
        return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: 'Sensor type not found.' });
      }
      await record.destroy();
      return reply.send({ statusCode: 200, deleted: true, id: req.params.id });
    } catch (err) {
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
    }
  });
}

