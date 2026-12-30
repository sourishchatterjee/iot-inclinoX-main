import { Op } from 'sequelize';
import { MonitoredZone, Site, Device, Project, Organization, AssetType } from '../../models/index.js';
import { authenticate } from '../../middleware/authMiddleware.js';
import { tenantScopeGuard } from '../../middleware/tenantScopeMiddleware.js';
import { invalidateDevicesCache } from '../devices/devices.routes.js';
import { findSiteByIdOrCode, findZoneByIdOrCode, findDeviceByIdOrCode } from '../../utils/lookupHelpers.js';

export const DISASTER_ASSET_TYPES = [
  { type: 'Slope', assetCategory: 'Slope & Landslide', hazardType: 'Slope Failure / Landslide', color: '#0284c7' },
  { type: 'RS Wall', assetCategory: 'Retaining & Earth Structures', hazardType: 'Wall Tilt / Earth Pressure', color: '#475569' },
  { type: 'Dam & Reservoir', assetCategory: 'Hydro & Dam Infrastructure', hazardType: 'Dam Seepage / Deformation', color: '#0ea5e9' },
  { type: 'Spillway & Barrage', assetCategory: 'Hydro & Dam Infrastructure', hazardType: 'Hydraulic / Structural', color: '#f59e0b' },
  { type: 'Embankment & Levee', assetCategory: 'Retaining & Earth Structures', hazardType: 'Breach / Settlement', color: '#0d9488' },
  { type: 'Landslide Zone', assetCategory: 'Slope & Landslide', hazardType: 'Landslide / Creep', color: '#ea580c' },
  { type: 'Rockfall & Cliff', assetCategory: 'Slope & Landslide', hazardType: 'Rockfall / Detachment', color: '#dc2626' },
  { type: 'Debris Flow Path', assetCategory: 'Slope & Landslide', hazardType: 'Debris Flow / Mudslide', color: '#d97706' },
  { type: 'Bridge & Viaduct', assetCategory: 'Transport & Bridges', hazardType: 'Pier Tilt / Scour', color: '#6366f1' },
  { type: 'Tunnel & Cavern', assetCategory: 'Underground & Tunnels', hazardType: 'Convergence / Collapse', color: '#7c3aed' },
  { type: 'Flood & River Basin', assetCategory: 'Hydro & Flood', hazardType: 'Flash Flood / River Surge', color: '#0369a1' },
  { type: 'Tailings Dam & Mine', assetCategory: 'Mining & Industrial', hazardType: 'Tailings Liquefaction', color: '#b45309' },
  { type: 'Coastal Seawall & Dyke', assetCategory: 'Coastal & Storm Surge', hazardType: 'Cyclone / Storm Surge', color: '#0891b2' },
  { type: 'Pipeline & Utility', assetCategory: 'Lifeline Corridors', hazardType: 'Ground Movement / Rupture', color: '#059669' },
  { type: 'Critical Building', assetCategory: 'Critical Infrastructure', hazardType: 'Seismic / Structural Tilt', color: '#be123c' },
  { type: 'Railway & Highway Cut', assetCategory: 'Transport & Bridges', hazardType: 'Cut Slope Failure', color: '#9333ea' },
  { type: 'Power Substation & Tower', assetCategory: 'Energy & Grid', hazardType: 'Foundation / Wind Tilt', color: '#ca8a04' },
  { type: 'Seismic Fault Zone', assetCategory: 'Geohazard & Seismic', hazardType: 'Earthquake / Fault Slip', color: '#991b1b' },
];

function isZoneInOrg(zone, userOrgId) {
  if (!zone || !userOrgId) return false;
  const target = String(userOrgId);
  if (zone.organizationId && String(zone.organizationId) === target) return true;
  if (zone.Site?.organizationId && String(zone.Site.organizationId) === target) return true;
  if (zone.Site?.Project?.organizationId && String(zone.Site.Project.organizationId) === target) return true;
  return false;
}

export async function monitoredZonesRoutes(fastify) {
  for (const base of ['/api/monitored-zones', '/api/structures']) {
    fastify.get(`${base}/asset-types`, { preHandler: [authenticate(fastify)] }, async (req, reply) => {
      try {
        const dbTypes = await AssetType.findAll({
          where: { isActive: true },
          order: [['id', 'ASC']],
        });
        return reply.send({
          statusCode: 200,
          assetTypes: dbTypes && dbTypes.length > 0 ? dbTypes : DISASTER_ASSET_TYPES,
        });
      } catch (_) {
        return reply.send({ statusCode: 200, assetTypes: DISASTER_ASSET_TYPES });
      }
    });

    fastify.get(base, { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
      try {
        if (req.user.role !== 'SUPER_ADMIN' && !req.user.organizationId) {
          return reply.send({ statusCode: 200, monitoredZones: [], structures: [] });
        }
        const allZones = await MonitoredZone.findAll({
          include: [{ model: Site, include: [Project, Organization] }, Device],
          order: [['createdAt', 'DESC']],
        });
        const list = req.user.role === 'SUPER_ADMIN'
          ? (allZones || [])
          : (allZones || []).filter((z) => isZoneInOrg(z, req.user.organizationId));
        return reply.send({ statusCode: 200, monitoredZones: list, structures: list });
      } catch (_) {
        return reply.send({ statusCode: 200, monitoredZones: [], structures: [] });
      }
    });

    fastify.get(`${base}/:id`, { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
      try {
        const { id } = req.params;
        const zone = await findZoneByIdOrCode(MonitoredZone, id, {
          include: [{ model: Site, include: [Project, Organization] }, Device],
        });
        if (!zone) {
          return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: 'Monitored zone not found' });
        }
        if (req.user.role !== 'SUPER_ADMIN' && !isZoneInOrg(zone, req.user.organizationId)) {
          return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Access denied for this organization.' });
        }
        return reply.send({ statusCode: 200, monitoredZone: zone, structure: zone });
      } catch (err) {
        return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
      }
    });

    fastify.post(base, { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
      try {
        if (req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ORG_ADMIN') {
          return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Only Administrators can create monitored zones.' });
        }

        const { siteId, projectId, organizationId, name, type, assetCategory, hazardType, heightElevation, latitude, longitude, description, status, polygon, polygonColor } = req.body;
        const cleanPolygon = Array.isArray(polygon)
          ? polygon.map((pt) => ({ lat: parseFloat(pt?.lat), lng: parseFloat(pt?.lng) })).filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng))
          : [];

        const siteObj = siteId ? await findSiteByIdOrCode(Site, siteId) : null;
        const parsedProjectId = projectId !== undefined && projectId !== '' && projectId !== null ? parseInt(projectId, 10) : NaN;
        let resolvedProjectId = Number.isFinite(parsedProjectId) ? parsedProjectId : (siteObj?.projectId || null);
        if (!resolvedProjectId) {
          const fallbackProj = await Project.findOne({ order: [['id', 'ASC']] }).catch(() => null);
          resolvedProjectId = fallbackProj?.id || null;
        }
        const projectObj = resolvedProjectId ? await Project.findByPk(resolvedProjectId).catch(() => null) : null;
        const parsedOrgId = organizationId !== undefined && organizationId !== '' && organizationId !== null ? parseInt(organizationId, 10) : NaN;
        let targetOrgId = req.user.role === 'ORG_ADMIN'
          ? req.user.organizationId
          : (Number.isFinite(parsedOrgId) ? parsedOrgId : (siteObj?.organizationId || projectObj?.organizationId || req.user.organizationId || null));
        if (!targetOrgId) {
          const fallbackOrg = await Organization.findOne({ order: [['id', 'ASC']] }).catch(() => null);
          targetOrgId = fallbackOrg?.id || null;
        }

        const zoneCode = req.body.code || `ZONE-${Date.now().toString().slice(-6)}`;
        const resolvedType = type || 'Slope';
        const metaMatch = DISASTER_ASSET_TYPES.find((a) => a.type.toLowerCase() === String(resolvedType).toLowerCase());
        const zone = await MonitoredZone.create({
          code: zoneCode,
          siteId: siteObj?.siteId || siteId || null,
          projectId: resolvedProjectId,
          organizationId: targetOrgId,
          name: name || `Monitored Zone ${zoneCode}`,
          type: resolvedType,
          assetCategory: assetCategory || metaMatch?.assetCategory || 'Disaster Management',
          hazardType: hazardType || metaMatch?.hazardType || 'Structural / Slope',
          heightElevation: heightElevation !== undefined && heightElevation !== '' ? parseFloat(heightElevation) : 15.0,
          latitude: latitude !== undefined && latitude !== '' ? parseFloat(latitude) : 22.5726,
          longitude: longitude !== undefined && longitude !== '' ? parseFloat(longitude) : 88.3639,
          description: description || '',
          status: status || 'ACTIVE',
          polygon: cleanPolygon,
          polygonColor: polygonColor || metaMatch?.color || '#7c3aed',
        });

        const loaded = await MonitoredZone.findByPk(zone.id, {
          include: [{ model: Site, include: [Project, Organization] }, Device],
        });
        return reply.status(201).send({ statusCode: 201, monitoredZone: loaded || zone, structure: loaded || zone });
      } catch (err) {
        return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
      }
    });

    fastify.put(`${base}/:id`, { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
      try {
        const { id } = req.params;
        const zone = await findZoneByIdOrCode(MonitoredZone, id, { include: [{ model: Site, include: [Project] }] });
        if (!zone) return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: 'Monitored zone not found' });

        if (req.user.role !== 'SUPER_ADMIN') {
          if (req.user.role === 'ORG_ADMIN') {
            if (!isZoneInOrg(zone, req.user.organizationId)) {
              return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Cannot modify monitored zones belonging to other organizations.' });
            }
          } else {
            return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Only Administrators can modify monitored zones.' });
          }
        }

        const updateData = { ...req.body };
        delete updateData.id;
        delete updateData.code;
        if (Array.isArray(updateData.polygon)) {
          updateData.polygon = updateData.polygon.map((pt) => ({ lat: parseFloat(pt?.lat), lng: parseFloat(pt?.lng) })).filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng));
        }
        let siteObj = null;
        if (updateData.siteId !== undefined) {
          siteObj = updateData.siteId ? await findSiteByIdOrCode(Site, updateData.siteId) : null;
          updateData.siteId = siteObj?.siteId || updateData.siteId || null;
        }
        if (updateData.projectId !== undefined) {
          const pId = updateData.projectId !== '' && updateData.projectId !== null ? parseInt(updateData.projectId, 10) : NaN;
          updateData.projectId = Number.isFinite(pId) ? pId : (siteObj?.projectId || zone.projectId || null);
        }
        if (updateData.organizationId !== undefined) {
          const oId = updateData.organizationId !== '' && updateData.organizationId !== null ? parseInt(updateData.organizationId, 10) : NaN;
          updateData.organizationId = Number.isFinite(oId) ? oId : (siteObj?.organizationId || zone.organizationId || null);
        }
        if (req.user.role === 'ORG_ADMIN') updateData.organizationId = req.user.organizationId;

        await zone.update(updateData);
        const loaded = await MonitoredZone.findByPk(zone.id, {
          include: [{ model: Site, include: [Project, Organization] }, Device],
        });
        return reply.send({ statusCode: 200, message: 'Monitored zone updated successfully', monitoredZone: loaded || zone, structure: loaded || zone });
      } catch (err) {
        return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
      }
    });

    fastify.put(`${base}/:id/polygon`, { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
      try {
        const { id } = req.params;
        const zone = await findZoneByIdOrCode(MonitoredZone, id, { include: [{ model: Site, include: [Project] }] });
        if (!zone) return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: 'Monitored zone not found' });

        if (req.user.role !== 'SUPER_ADMIN') {
          if (req.user.role === 'ORG_ADMIN') {
            if (!isZoneInOrg(zone, req.user.organizationId)) {
              return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Cannot modify monitored zones belonging to other organizations.' });
            }
          } else {
            return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Only Administrators can modify monitored zone polygons.' });
          }
        }

        const rawPolygon = Array.isArray(req.body?.polygon) ? req.body.polygon : [];
        const cleanPolygon = rawPolygon.map((pt) => ({ lat: parseFloat(pt?.lat), lng: parseFloat(pt?.lng) })).filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng));
        const updateFields = { polygon: cleanPolygon };
        if (req.body?.polygonColor) updateFields.polygonColor = String(req.body.polygonColor);

        await zone.update(updateFields);
        const loaded = await MonitoredZone.findByPk(zone.id, { include: [{ model: Site, include: [Project, Organization] }, Device] });
        return reply.send({
          statusCode: 200,
          message: `Saved ${cleanPolygon.length} polygon point(s) for ${zone.name}`,
          monitoredZone: loaded || zone,
          structure: loaded || zone,
        });
      } catch (err) {
        return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
      }
    });

    fastify.delete(`${base}/:id`, { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
      try {
        const { id } = req.params;
        const zone = await findZoneByIdOrCode(MonitoredZone, id, { include: [{ model: Site, include: [Project] }] });
        if (!zone) return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: 'Monitored zone not found' });

        if (req.user.role !== 'SUPER_ADMIN') {
          if (req.user.role === 'ORG_ADMIN') {
            if (!isZoneInOrg(zone, req.user.organizationId)) {
              return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Cannot delete monitored zones belonging to other organizations.' });
            }
          } else {
            return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Only Administrators can delete monitored zones.' });
          }
        }

        await Device.update({ structureId: null }, { where: { structureId: zone.code || String(zone.id) } }).catch(() => {});
        await zone.destroy();
        return reply.send({ statusCode: 200, message: 'Monitored zone deleted successfully' });
      } catch (err) {
        return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
      }
    });

    fastify.put(`${base}/:id/devices/:deviceId/location`, { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
      try {
        const { id, deviceId } = req.params;
        const { latitude, longitude } = req.body || {};
        const parsedLat = latitude !== undefined && latitude !== null && latitude !== '' ? parseFloat(latitude) : null;
        const parsedLng = longitude !== undefined && longitude !== null && longitude !== '' ? parseFloat(longitude) : null;
        if (parsedLat === null || isNaN(parsedLat) || parsedLng === null || isNaN(parsedLng)) {
          return reply.status(400).send({ statusCode: 400, error: 'Validation Error', message: 'Valid numeric latitude and longitude are required.' });
        }

        const zone = await findZoneByIdOrCode(MonitoredZone, id);
        if (!zone) return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: 'Monitored zone not found' });

        const device = await findDeviceByIdOrCode(Device, deviceId);
        if (!device) return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: 'Device not found' });

        if (req.user.role !== 'SUPER_ADMIN' && req.user.role === 'ORG_ADMIN' && device.organizationId && device.organizationId !== req.user.organizationId) {
          return reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: 'Cannot modify devices belonging to other organizations.' });
        }

        await device.update({
          latitude: parsedLat,
          longitude: parsedLng,
          structureId: device.structureId || zone.id,
          siteId: device.siteId || zone.siteId || null,
        });
        const updatedDevice = await Device.findByPk(device.id, { include: [{ model: Site, include: [Project, Organization] }, MonitoredZone] });
        invalidateDevicesCache();
        return reply.send({ statusCode: 200, message: 'Device location updated successfully', device: updatedDevice || device });
      } catch (err) {
        return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
      }
    });

    fastify.put(`${base}/:id/devices/locations`, { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
      try {
        const { id } = req.params;
        const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
        if (updates.length === 0) {
          return reply.status(400).send({ statusCode: 400, error: 'Validation Error', message: 'At least one device location update is required.' });
        }
        const zone = await findZoneByIdOrCode(MonitoredZone, id);
        if (!zone) return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: 'Monitored zone not found' });

        const updatedDevices = [];
        for (const item of updates) {
          const devId = item?.deviceId || item?.id;
          const parsedLat = item?.latitude !== undefined && item?.latitude !== null && item?.latitude !== '' ? parseFloat(item.latitude) : null;
          const parsedLng = item?.longitude !== undefined && item?.longitude !== null && item?.longitude !== '' ? parseFloat(item.longitude) : null;
          if (!devId || parsedLat === null || isNaN(parsedLat) || parsedLng === null || isNaN(parsedLng)) continue;

          const device = await findDeviceByIdOrCode(Device, devId);
          if (!device) continue;
          if (req.user.role !== 'SUPER_ADMIN' && req.user.role === 'ORG_ADMIN' && device.organizationId && device.organizationId !== req.user.organizationId) continue;

          await device.update({
            latitude: parsedLat,
            longitude: parsedLng,
            structureId: device.structureId || zone.id,
            siteId: device.siteId || zone.siteId || null,
          });
          const loaded = await Device.findByPk(device.id, { include: [{ model: Site, include: [Project, Organization] }, MonitoredZone] });
          updatedDevices.push(loaded || device);
        }
        invalidateDevicesCache();
        return reply.send({ statusCode: 200, message: `Updated locations for ${updatedDevices.length} device(s).`, devices: updatedDevices });
      } catch (err) {
        return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: err.message });
      }
    });
  }
}

