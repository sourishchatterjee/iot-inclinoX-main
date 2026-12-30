import { Op } from 'sequelize';
import { InstrumentType } from '../../models/index.js';
import { authenticate } from '../../middleware/authMiddleware.js';
import { DEFAULT_INSTRUMENT_TYPES } from '../../constants/instrumentTypes.js';

export async function instrumentTypesRoutes(fastify) {
  await InstrumentType.sequelize?.query?.(
    'ALTER TABLE instrument_types ADD COLUMN IF NOT EXISTS "deviceCategory" VARCHAR(64);'
  ).catch(() => {});
  await InstrumentType.sequelize?.query?.(
    'ALTER TABLE instrument_types ADD COLUMN IF NOT EXISTS "sensorType" VARCHAR(255);'
  ).catch(() => {});

  fastify.get('/api/instrument-types', { preHandler: [authenticate(fastify)] }, async (req, reply) => {
    try {
      const { activeOnly, search, deviceCategory, sensorType } = req.query || {};
      const where = {};
      if (String(activeOnly) === 'true') {
        where.isActive = true;
      }
      if (deviceCategory && String(deviceCategory).trim() && String(deviceCategory).toUpperCase() !== 'ALL') {
        where.deviceCategory = String(deviceCategory).trim();
      }
      if (sensorType && String(sensorType).trim() && String(sensorType).toUpperCase() !== 'ALL') {
        where.sensorType = String(sensorType).trim();
      }
      if (search && String(search).trim()) {
        const q = `%${String(search).trim()}%`;
        where[Op.or] = [
          { type: { [Op.iLike]: q } },
          { label: { [Op.iLike]: q } },
          { engUnit: { [Op.iLike]: q } },
          { deviceCategory: { [Op.iLike]: q } },
          { sensorType: { [Op.iLike]: q } },
        ];
      }
      let instrumentTypes = await InstrumentType.findAll({
        where,
        order: [['id', 'ASC']],
      });
      if ((!instrumentTypes || instrumentTypes.length === 0) && !search && !deviceCategory && !sensorType) {
        instrumentTypes = DEFAULT_INSTRUMENT_TYPES;
      }
      return reply.send({ statusCode: 200, instrumentTypes });
    } catch (err) {
      return reply.status(500).send({ statusCode: 500, error: 'Internal Server Error', message: err.message });
    }
  });

  fastify.post('/api/instrument-types', { preHandler: [authenticate(fastify)] }, async (req, reply) => {
    try {
      if (req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ORG_ADMIN') {
        return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Only Administrators can manage instrument types.' });
      }
      const {
        type,
        label,
        deviceCategory,
        sensorType,
        icon,
        color,
        rawUnit,
        engUnit,
        compatibleInterfaces,
        description,
        isActive,
      } = req.body || {};
      if (!type || !String(type).trim()) {
        return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: 'Instrument type name is required.' });
      }
      const cleanType = String(type).trim();
      const existing = await InstrumentType.findOne({ where: { type: { [Op.iLike]: cleanType } } });
      if (existing) {
        return reply.status(409).send({ statusCode: 409, error: 'Conflict', message: `Instrument type "${cleanType}" already exists.` });
      }
      const created = await InstrumentType.create({
        type: cleanType,
        label: label ? String(label).trim() : cleanType,
        deviceCategory: deviceCategory ? String(deviceCategory).trim() : 'Datalogger',
        sensorType: sensorType ? String(sensorType).trim() : null,
        icon: icon || 'gauge',
        color: color || '#0ea5e9',
        rawUnit: rawUnit ? String(rawUnit).trim() : 'Hz',
        engUnit: engUnit ? String(engUnit).trim() : 'unit',
        compatibleInterfaces: Array.isArray(compatibleInterfaces) ? compatibleInterfaces : [],
        description: description || null,
        isActive: isActive !== undefined ? Boolean(isActive) : true,
      });
      return reply.status(201).send({ statusCode: 201, instrumentType: created });
    } catch (err) {
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
    }
  });

  fastify.put('/api/instrument-types/:id', { preHandler: [authenticate(fastify)] }, async (req, reply) => {
    try {
      if (req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ORG_ADMIN') {
        return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Only Administrators can manage instrument types.' });
      }
      const record = await InstrumentType.findByPk(req.params.id);
      if (!record) {
        return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: 'Instrument type not found.' });
      }
      const {
        type,
        label,
        deviceCategory,
        sensorType,
        icon,
        color,
        rawUnit,
        engUnit,
        compatibleInterfaces,
        description,
        isActive,
      } = req.body || {};
      await record.update({
        type: type !== undefined ? String(type).trim() : record.type,
        label: label !== undefined ? String(label).trim() : record.label,
        deviceCategory: deviceCategory !== undefined ? String(deviceCategory).trim() : record.deviceCategory,
        sensorType: sensorType !== undefined ? (sensorType ? String(sensorType).trim() : null) : record.sensorType,
        icon: icon !== undefined ? icon : record.icon,
        color: color !== undefined ? color : record.color,
        rawUnit: rawUnit !== undefined ? String(rawUnit).trim() : record.rawUnit,
        engUnit: engUnit !== undefined ? String(engUnit).trim() : record.engUnit,
        compatibleInterfaces: Array.isArray(compatibleInterfaces) ? compatibleInterfaces : record.compatibleInterfaces,
        description: description !== undefined ? description : record.description,
        isActive: isActive !== undefined ? Boolean(isActive) : record.isActive,
      });
      return reply.send({ statusCode: 200, instrumentType: record });
    } catch (err) {
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
    }
  });

  fastify.delete('/api/instrument-types/:id', { preHandler: [authenticate(fastify)] }, async (req, reply) => {
    try {
      if (req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ORG_ADMIN') {
        return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Only Administrators can manage instrument types.' });
      }
      const record = await InstrumentType.findByPk(req.params.id);
      if (!record) {
        return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: 'Instrument type not found.' });
      }
      await record.destroy();
      return reply.send({ statusCode: 200, deleted: true, id: req.params.id });
    } catch (err) {
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
    }
  });
}

