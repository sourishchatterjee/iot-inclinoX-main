import { Op } from 'sequelize';
import { AssetType } from '../../models/index.js';
import { authenticate } from '../../middleware/authMiddleware.js';
import { DEFAULT_ASSET_TYPES } from '../../constants/assetTypes.js';

export async function assetTypesRoutes(fastify) {
  fastify.get('/api/asset-types', { preHandler: [authenticate(fastify)] }, async (req, reply) => {
    try {
      const { activeOnly, search } = req.query || {};
      const where = {};
      if (String(activeOnly) === 'true') {
        where.isActive = true;
      }
      if (search && String(search).trim()) {
        const q = `%${String(search).trim()}%`;
        where[Op.or] = [
          { type: { [Op.iLike]: q } },
          { assetCategory: { [Op.iLike]: q } },
          { hazardType: { [Op.iLike]: q } },
        ];
      }
      let assetTypes = await AssetType.findAll({
        where,
        order: [['id', 'ASC']],
      });
      if ((!assetTypes || assetTypes.length === 0) && !search) {
        assetTypes = DEFAULT_ASSET_TYPES;
      }
      return reply.send({ statusCode: 200, assetTypes });
    } catch (err) {
      return reply.status(500).send({ statusCode: 500, error: 'Internal Server Error', message: err.message });
    }
  });

  fastify.post('/api/asset-types', { preHandler: [authenticate(fastify)] }, async (req, reply) => {
    try {
      if (req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ORG_ADMIN') {
        return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Only Administrators can manage asset types.' });
      }
      const { type, assetCategory, hazardType, color, icon, description, isActive } = req.body || {};
      if (!type || !String(type).trim()) {
        return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: 'Asset type name is required.' });
      }
      const cleanType = String(type).trim();
      const existing = await AssetType.findOne({ where: { type: { [Op.iLike]: cleanType } } });
      if (existing) {
        return reply.status(409).send({ statusCode: 409, error: 'Conflict', message: `Asset type "${cleanType}" already exists.` });
      }
      const created = await AssetType.create({
        type: cleanType,
        assetCategory: assetCategory ? String(assetCategory).trim() : 'Disaster Management',
        hazardType: hazardType ? String(hazardType).trim() : 'Structural / Slope',
        color: color || '#0284c7',
        icon: icon || 'Mountain',
        description: description || null,
        isActive: isActive !== undefined ? Boolean(isActive) : true,
      });
      return reply.status(201).send({ statusCode: 201, assetType: created });
    } catch (err) {
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
    }
  });

  fastify.put('/api/asset-types/:id', { preHandler: [authenticate(fastify)] }, async (req, reply) => {
    try {
      if (req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ORG_ADMIN') {
        return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Only Administrators can manage asset types.' });
      }
      const record = await AssetType.findByPk(req.params.id);
      if (!record) {
        return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: 'Asset type not found.' });
      }
      const { type, assetCategory, hazardType, color, icon, description, isActive } = req.body || {};
      await record.update({
        type: type !== undefined ? String(type).trim() : record.type,
        assetCategory: assetCategory !== undefined ? String(assetCategory).trim() : record.assetCategory,
        hazardType: hazardType !== undefined ? String(hazardType).trim() : record.hazardType,
        color: color !== undefined ? color : record.color,
        icon: icon !== undefined ? icon : record.icon,
        description: description !== undefined ? description : record.description,
        isActive: isActive !== undefined ? Boolean(isActive) : record.isActive,
      });
      return reply.send({ statusCode: 200, assetType: record });
    } catch (err) {
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
    }
  });

  fastify.delete('/api/asset-types/:id', { preHandler: [authenticate(fastify)] }, async (req, reply) => {
    try {
      if (req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ORG_ADMIN') {
        return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Only Administrators can manage asset types.' });
      }
      const record = await AssetType.findByPk(req.params.id);
      if (!record) {
        return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: 'Asset type not found.' });
      }
      await record.destroy();
      return reply.send({ statusCode: 200, deleted: true, id: req.params.id });
    } catch (err) {
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
    }
  });
}

