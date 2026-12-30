import { Op } from 'sequelize';
import {
  Instrument,
  DataloggerChannel,
  InstrumentCalibration,
  InstrumentInstallation,
  CommissioningChecklist,
  Device,
} from '../../models/index.js';
import { authenticate } from '../../middleware/authMiddleware.js';
import { tenantScopeGuard } from '../../middleware/tenantScopeMiddleware.js';
import { invalidateDevicesCache } from '../devices/devices.routes.js';
import { setSensorMetadata, deleteSensorMetadata, setGatewayChannelsMetadata } from '../../services/valkeyService.js';
import { desc } from 'drizzle-orm';
import { db } from '../../config/drizzle.js';
import { sensorReadings } from '../../db/schema.js';
import { findInstrumentByIdOrCode, findDeviceByIdOrCode, resolveLegacyOrSerialId } from '../../utils/lookupHelpers.js';

const DEFAULT_CHECKS = [
  { checkKey: 'connectivity', label: 'Network connectivity', sampleResult: 'Last packet received' },
  { checkKey: 'raw_reading', label: 'Sensor raw reading', sampleResult: '2450 Hz' },
  { checkKey: 'eng_reading', label: 'Engineering reading', sampleResult: '47.6 kPa' },
  { checkKey: 'baseline', label: 'Baseline record', sampleResult: 'Pending engineer review' },
  { checkKey: 'verified', label: 'Installation verified', sampleResult: 'Location and photos' },
];

// In-memory fallback store used automatically when PostgreSQL is offline
const memInstruments = new Map();
const memChannels = new Map(); // dataloggerDeviceId -> array of channel objects
const memEquipmentLocations = new Map();

function isDbConnectionError(err) {
  if (!err) return false;
  const name = String(err.name || '');
  const msg = String(err.message || '') + ' ' + String(err.errors?.[0]?.message || '');
  return (
    name.includes('SequelizeConnection') ||
    name === 'AggregateError' ||
    msg.includes('ECONNREFUSED') ||
    msg.includes('connect') ||
    msg.includes('Connection')
  );
}

function getErrMsg(err) {
  return err?.errors?.[0]?.message || err?.message || err?.name || 'Unexpected server error';
}

function getOrCreateMemChannels(deviceId) {
  if (!memChannels.has(deviceId)) {
    memChannels.set(deviceId, []);
  }
  return memChannels.get(deviceId);
}

async function ensureChecklist(instrumentId) {
  const existing = await CommissioningChecklist.findAll({
    where: { instrumentId },
    order: [['id', 'ASC']],
  });
  if (existing.length > 0) return existing;

  return await CommissioningChecklist.bulkCreate(
    DEFAULT_CHECKS.map(c => ({
      instrumentId,
      checkKey: c.checkKey,
      label: c.label,
      sampleResult: c.sampleResult,
      confirmed: false,
    })),
    { ignoreDuplicates: true }
  );
}

export async function instrumentationRoutes(fastify) {
  // Ensure interfaceType column allows NULL and multi-sensor live telemetry columns exist
  await DataloggerChannel.sequelize?.query?.(
    'ALTER TABLE datalogger_channels ALTER COLUMN "interfaceType" DROP NOT NULL;'
  ).catch(() => {});
  const instAlterQueries = [
    'ALTER TABLE instruments ADD COLUMN IF NOT EXISTS "lastValue" FLOAT;',
    'ALTER TABLE instruments ADD COLUMN IF NOT EXISTS "lastRawValue" FLOAT;',
    'ALTER TABLE instruments ADD COLUMN IF NOT EXISTS "lastUnit" VARCHAR(32);',
    'ALTER TABLE instruments ADD COLUMN IF NOT EXISTS "lastRawUnit" VARCHAR(32);',
    'ALTER TABLE instruments ADD COLUMN IF NOT EXISTS "lastReadingAt" TIMESTAMP WITH TIME ZONE;',
    'ALTER TABLE instruments ADD COLUMN IF NOT EXISTS "alarmActive" BOOLEAN DEFAULT false;',
    'ALTER TABLE instruments ADD COLUMN IF NOT EXISTS "latestTelemetry" JSONB;',
  ];
  for (const sql of instAlterQueries) {
    await Instrument.sequelize?.query?.(sql).catch(() => {});
  }

  // 1. List all instruments (with calibration, installation, commissioningChecks)
  fastify.get('/api/instruments', { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
    try {
      const where = {};
      if (req.user?.role && req.user.role !== 'SUPER_ADMIN' && req.user.organizationId) {
        const orgDevices = await Device.findAll({
          where: { organizationId: req.user.organizationId },
          attributes: ['id', 'deviceCode'],
          raw: true,
        });
        const orgDeviceIds = orgDevices.flatMap((d) => [d.deviceCode, String(d.id)]).filter(Boolean);
        if (orgDeviceIds.length > 0) {
          where[Op.or] = [
            { organizationId: req.user.organizationId },
            { associatedDeviceId: { [Op.in]: orgDeviceIds } },
          ];
        } else {
          where.organizationId = req.user.organizationId;
        }
      }
      if (req.query?.siteId) {
        where.siteId = req.query.siteId;
      }

      const targetDeviceParam = req.query?.deviceId || req.query?.dataloggerId;
      if (targetDeviceParam && String(targetDeviceParam).trim()) {
        const cleanDevParam = String(targetDeviceParam).trim();
        const targetDev = await findDeviceByIdOrCode(Device, cleanDevParam);
        const devKeys = targetDev
          ? [...new Set([targetDev.deviceCode, String(targetDev.id), cleanDevParam].filter(Boolean))]
          : [cleanDevParam];

        const mappedChs = await DataloggerChannel.findAll({
          where: { dataloggerDeviceId: { [Op.in]: devKeys } },
          attributes: ['instrumentId'],
          raw: true,
        }).catch(() => []);
        const chInstIds = mappedChs.map((c) => c.instrumentId).filter(Boolean);

        const devFilterOr = [
          { associatedDeviceId: { [Op.in]: devKeys } },
          ...(chInstIds.length > 0
            ? [
                { instrumentCode: { [Op.in]: chInstIds } },
                { id: { [Op.in]: chInstIds.filter((v) => /^\d+$/.test(String(v))).map(Number) } },
              ]
            : []),
        ];
        where[Op.and] = [...(where[Op.and] || []), { [Op.or]: devFilterOr }];
      }

      const instruments = await Instrument.findAll({
        where,
        include: [
          { model: InstrumentCalibration, as: 'calibration' },
          { model: InstrumentInstallation, as: 'installation' },
          { model: CommissioningChecklist, as: 'commissioningChecks' },
        ],
        order: [['createdAt', 'DESC']],
      });

      // Fallback lookup for legacy rows where instrumentCode is null so sourceKey join missed installation/calibration/checks
      const missingKeySet = new Set();
      instruments.forEach((inst) => {
        if (!inst.calibration || !inst.installation || !inst.commissioningChecks?.length) {
          if (inst.instrumentCode) missingKeySet.add(String(inst.instrumentCode));
          if (inst.id !== undefined && inst.id !== null) missingKeySet.add(String(inst.id));
        }
      });
      const fallbackKeys = Array.from(missingKeySet);
      const [fallbackCals, fallbackInsts, fallbackChecks] = fallbackKeys.length > 0
        ? await Promise.all([
            InstrumentCalibration.findAll({ where: { instrumentId: { [Op.in]: fallbackKeys } }, raw: true }).catch(() => []),
            InstrumentInstallation.findAll({ where: { instrumentId: { [Op.in]: fallbackKeys } }, raw: true }).catch(() => []),
            CommissioningChecklist.findAll({ where: { instrumentId: { [Op.in]: fallbackKeys } }, order: [['id', 'ASC']], raw: true }).catch(() => []),
          ])
        : [[], [], []];
      const calByKey = new Map(fallbackCals.map((c) => [String(c.instrumentId).toLowerCase(), c]));
      const instlByKey = new Map(fallbackInsts.map((i) => [String(i.instrumentId).toLowerCase(), i]));
      const chkByKey = new Map();
      fallbackChecks.forEach((c) => {
        const k = String(c.instrumentId).toLowerCase();
        if (!chkByKey.has(k)) chkByKey.set(k, []);
        chkByKey.get(k).push(c);
      });

      // Overlay fresher TimescaleDB sensor_readings snapshots via Drizzle ORM
      let latestSensorMap = new Map();
      try {
        const srRows = await db
          .select()
          .from(sensorReadings)
          .orderBy(desc(sensorReadings.timestamp))
          .limit(Math.max(500, instruments.length * 10));
        for (const row of srRows) {
          if (row?.instrumentId) {
            const key = String(row.instrumentId).toLowerCase();
            if (!latestSensorMap.has(key)) {
              latestSensorMap.set(key, row);
            }
          }
        }
      } catch (_) {}

      const enrichedInstruments = instruments.map((inst) => {
        const plain = inst.toJSON ? inst.toJSON() : { ...inst };
        const codeKey = plain.instrumentCode ? String(plain.instrumentCode).toLowerCase() : null;
        const idKey = plain.id !== undefined && plain.id !== null ? String(plain.id).toLowerCase() : null;
        if (!plain.calibration) {
          plain.calibration = (codeKey && calByKey.get(codeKey)) || (idKey && calByKey.get(idKey)) || null;
        }
        if (!plain.installation) {
          plain.installation = (codeKey && instlByKey.get(codeKey)) || (idKey && instlByKey.get(idKey)) || null;
        }
        if (!Array.isArray(plain.commissioningChecks) || plain.commissioningChecks.length === 0) {
          plain.commissioningChecks = (codeKey && chkByKey.get(codeKey)) || (idKey && chkByKey.get(idKey)) || [];
        }
        const instKey = codeKey || idKey;
        const tsRow = latestSensorMap.get(instKey) || (idKey ? latestSensorMap.get(idKey) : null);
        if (!tsRow) return plain;

        const curMs = plain.lastReadingAt ? new Date(plain.lastReadingAt).getTime() : 0;
        const tsMs = tsRow.timestamp ? new Date(tsRow.timestamp).getTime() : 0;
        if (tsMs > curMs || plain.lastValue === null || plain.lastValue === undefined) {
          plain.lastValue = tsRow.value ?? plain.lastValue;
          plain.lastRawValue = tsRow.rawValue ?? plain.lastRawValue;
          plain.lastUnit = tsRow.unit || plain.lastUnit;
          plain.lastRawUnit = tsRow.rawUnit || plain.lastRawUnit;
          plain.lastReadingAt = tsRow.timestamp || plain.lastReadingAt;
          plain.alarmActive = tsRow.alarmActive !== undefined ? Boolean(tsRow.alarmActive) : plain.alarmActive;
          plain.latestTelemetry = {
            ...(plain.latestTelemetry || {}),
            ...(tsRow.rawPayload || {}),
            deviceId: tsRow.deviceId || plain.associatedDeviceId,
            instrumentId: plain.id,
            channelCode: tsRow.channelCode || plain.latestTelemetry?.channelCode || null,
            value: plain.lastValue,
            rawValue: plain.lastRawValue,
            unit: plain.lastUnit,
            rawUnit: plain.lastRawUnit,
            temperature: tsRow.temperature ?? plain.latestTelemetry?.temperature ?? null,
            batteryVoltage: tsRow.batteryVoltage ?? plain.latestTelemetry?.batteryVoltage ?? null,
            csq: tsRow.csq ?? plain.latestTelemetry?.csq ?? null,
            alarmActive: plain.alarmActive,
            timestamp: plain.lastReadingAt,
          };
        }
        return plain;
      });

      return reply.send({ statusCode: 200, source: 'PostgreSQL', instruments: enrichedInstruments });
    } catch (err) {
      if (isDbConnectionError(err)) {
        return reply.send({
          statusCode: 200,
          source: 'InMemoryFallback',
          instruments: Array.from(memInstruments.values()),
        });
      }
      return reply.status(500).send({ statusCode: 500, error: 'Internal Server Error', message: getErrMsg(err) });
    }
  });

  // 2. Register a new physical instrument
  fastify.post('/api/instruments', { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
    const {
      id,
      instrumentType,
      type,
      serialNumber,
      manufacturer,
      associatedDeviceId,
      associatedDevice,
      siteId,
      projectId,
      organizationId,
      latitude,
      longitude,
      thresholds,
      rawUnit,
      engineeringUnit,
    } = req.body || {};

    const cleanId = String(id || '').trim().toUpperCase();
    if (!cleanId) {
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: 'Instrument ID is required.' });
    }

    const resolvedType = instrumentType || type || 'Piezometer';
    const resolvedDevice = (associatedDeviceId || associatedDevice || '').trim();
    const validDevice = resolvedDevice && resolvedDevice !== 'Unassigned' && resolvedDevice !== 'Not assigned'
      ? resolvedDevice
      : null;

    const latNum = latitude !== '' && latitude !== null && latitude !== undefined && !isNaN(parseFloat(latitude))
      ? parseFloat(latitude)
      : null;
    const lngNum = longitude !== '' && longitude !== null && longitude !== undefined && !isNaN(parseFloat(longitude))
      ? parseFloat(longitude)
      : null;

    const today = new Date().toISOString().slice(0, 10);

    try {
      const existing = await findInstrumentByIdOrCode(Instrument, cleanId);
      if (existing) {
        return reply.status(409).send({ statusCode: 409, error: 'Conflict', message: `Instrument ${cleanId} already exists.` });
      }

      const cleanSerial = String(serialNumber || '').trim();
      if (cleanSerial) {
        const allInsts = await Instrument.findAll({ attributes: ['id', 'instrumentCode', 'serialNumber'], raw: true });
        const dupSerial = allInsts.find(i => (i.instrumentCode || String(i.id)) !== cleanId && String(i.serialNumber || '').trim().toLowerCase() === cleanSerial.toLowerCase());
        if (dupSerial) {
          return reply.status(409).send({ statusCode: 409, error: 'Conflict', message: `Serial number "${cleanSerial}" is already assigned to ${dupSerial.instrumentCode || dupSerial.id}.` });
        }
      }

      const targetOrgId = req.user?.role === 'ORG_ADMIN'
        ? req.user.organizationId
        : (organizationId ? parseInt(organizationId, 10) : (req.user?.organizationId || null));

      const assignedPk = await resolveLegacyOrSerialId(Instrument, 'instruments', cleanId);
      const created = await Instrument.create({
        ...(assignedPk !== undefined ? { id: assignedPk } : {}),
        instrumentCode: cleanId,
        organizationId: targetOrgId,
        projectId: projectId ? parseInt(projectId, 10) : null,
        siteId: siteId || null,
        instrumentType: resolvedType,
        serialNumber: serialNumber || '',
        manufacturer: manufacturer || '',
        associatedDeviceId: validDevice,
        latitude: latNum,
        longitude: lngNum,
        thresholds: thresholds || { warning: 10, critical: 20, unit: engineeringUnit || 'kPa' },
        status: 'REGISTERED',
      });

      await InstrumentCalibration.create({
        instrumentId: cleanId,
        rawUnit: rawUnit || 'Hz',
        engineeringUnit: engineeringUnit || thresholds?.unit || 'kPa',
        method: 'Manufacturer formula',
        zeroReading: '0.0',
        coefficients: '',
        tempCorrection: 'Disabled',
        calibrationDate: today,
      });

      await InstrumentInstallation.create({
        instrumentId: cleanId,
        siteZone: 'Section A',
        chainage: '',
        depthM: '',
        latitude: latNum,
        longitude: lngNum,
        elevationM: '',
        installationDate: today,
      });

      await ensureChecklist(cleanId);

      const full = await findInstrumentByIdOrCode(Instrument, created.instrumentCode || created.id, {
        include: [
          { model: InstrumentCalibration, as: 'calibration' },
          { model: InstrumentInstallation, as: 'installation' },
          { model: CommissioningChecklist, as: 'commissioningChecks' },
        ],
      });

      if (full) setSensorMetadata(full).catch(() => {});
      return reply.status(201).send({ statusCode: 201, message: 'Instrument registered successfully.', instrument: full });
    } catch (err) {
      if (isDbConnectionError(err)) {
        if (memInstruments.has(cleanId)) {
          return reply.status(409).send({ statusCode: 409, error: 'Conflict', message: `Instrument ${cleanId} already exists.` });
        }
        const memObj = {
          id: cleanId,
          instrumentType: resolvedType,
          serialNumber: serialNumber || '',
          manufacturer: manufacturer || '',
          associatedDeviceId: validDevice,
          latitude: latNum,
          longitude: lngNum,
          thresholds: thresholds || { warning: 10, critical: 20, unit: engineeringUnit || 'kPa' },
          status: 'REGISTERED',
          calibration: {
            instrumentId: cleanId,
            rawUnit: rawUnit || 'Hz',
            engineeringUnit: engineeringUnit || thresholds?.unit || 'kPa',
            method: 'Manufacturer formula',
            zeroReading: '0.0',
            coefficients: '',
            tempCorrection: 'Disabled',
            calibrationDate: today,
          },
          installation: {
            instrumentId: cleanId,
            siteZone: 'Section A',
            chainage: '',
            depthM: '',
            latitude: latNum,
            longitude: lngNum,
            elevationM: '',
            installationDate: today,
          },
          commissioningChecks: DEFAULT_CHECKS.map(c => ({ ...c, confirmed: false })),
        };
        memInstruments.set(cleanId, memObj);
        return reply.status(201).send({ statusCode: 201, source: 'InMemoryFallback', message: 'Instrument registered (in-memory).', instrument: memObj });
      }
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: getErrMsg(err) });
    }
  });

  // 3. Update instrument thresholds
  fastify.put('/api/instruments/:id/thresholds', { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
    const { id } = req.params;
    const { warning, critical, unit } = req.body || {};
    try {
      const instrument = await findInstrumentByIdOrCode(Instrument, id);
      if (!instrument) {
        return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: `Instrument ${id} not found.` });
      }
      await instrument.update({
        thresholds: {
          ...(instrument.thresholds || {}),
          ...(warning !== undefined ? { warning: Number(warning) } : {}),
          ...(critical !== undefined ? { critical: Number(critical) } : {}),
          ...(unit !== undefined ? { unit } : {}),
        },
      });
      return reply.send({ statusCode: 200, message: 'Thresholds updated.', instrument });
    } catch (err) {
      if (isDbConnectionError(err)) {
        const mem = memInstruments.get(id);
        if (!mem) return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: `Instrument ${id} not found.` });
        mem.thresholds = {
          ...(mem.thresholds || {}),
          ...(warning !== undefined ? { warning: Number(warning) } : {}),
          ...(critical !== undefined ? { critical: Number(critical) } : {}),
          ...(unit !== undefined ? { unit } : {}),
        };
        return reply.send({ statusCode: 200, source: 'InMemoryFallback', message: 'Thresholds updated.', instrument: mem });
      }
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: getErrMsg(err) });
    }
  });

  // 3b. Update instrument identity / metadata (id is immutable; serialNumber uniqueness enforced)
  fastify.put('/api/instruments/:id', { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
    const { id } = req.params;
    const {
      instrumentType,
      type,
      serialNumber,
      manufacturer,
      associatedDeviceId,
      associatedDevice,
    } = req.body || {};

    try {
      const instrument = await findInstrumentByIdOrCode(Instrument, id);
      if (!instrument) {
        return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: `Instrument ${id} not found.` });
      }

      const cleanSerial = serialNumber !== undefined ? String(serialNumber || '').trim() : instrument.serialNumber;
      if (cleanSerial) {
        const allInsts = await Instrument.findAll({ attributes: ['id', 'serialNumber'], raw: true });
        const dupSerial = allInsts.find(
          i => i.id !== id && String(i.serialNumber || '').trim().toLowerCase() === cleanSerial.toLowerCase()
        );
        if (dupSerial) {
          return reply.status(409).send({
            statusCode: 409,
            error: 'Conflict',
            message: `Serial number "${cleanSerial}" is already assigned to ${dupSerial.id}.`,
          });
        }
      }

      let nextDeviceId = instrument.associatedDeviceId;
      if (associatedDeviceId !== undefined || associatedDevice !== undefined) {
        const rawDev = String(associatedDeviceId ?? associatedDevice ?? '').trim();
        nextDeviceId = rawDev && rawDev !== 'Unassigned' && rawDev !== 'Not assigned' ? rawDev : null;
      }

      const prevDeviceId = instrument.associatedDeviceId;
      await instrument.update({
        instrumentType: instrumentType || type || instrument.instrumentType,
        serialNumber: cleanSerial,
        manufacturer: manufacturer !== undefined ? String(manufacturer || '').trim() : instrument.manufacturer,
        associatedDeviceId: nextDeviceId,
      });

      // Clear stale channel mappings on the old datalogger if associatedDeviceId changed
      if (prevDeviceId && prevDeviceId !== nextDeviceId) {
        await DataloggerChannel.update(
          { instrumentId: null, interfaceType: null },
          { where: { dataloggerDeviceId: prevDeviceId, instrumentId: id } }
        ).catch(() => {});
      }

      return reply.send({ statusCode: 200, message: `Instrument ${id} updated.`, instrument });
    } catch (err) {
      if (isDbConnectionError(err)) {
        const mem = memInstruments.get(id);
        if (!mem) return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: `Instrument ${id} not found.` });
        const cleanSerial = serialNumber !== undefined ? String(serialNumber || '').trim() : mem.serialNumber;
        if (cleanSerial) {
          for (const other of memInstruments.values()) {
            if (other.id !== id && String(other.serialNumber || '').trim().toLowerCase() === cleanSerial.toLowerCase()) {
              return reply.status(409).send({ statusCode: 409, error: 'Conflict', message: `Serial number "${cleanSerial}" is already assigned to ${other.id}.` });
            }
          }
        }
        mem.instrumentType = instrumentType || type || mem.instrumentType;
        mem.serialNumber = cleanSerial;
        if (manufacturer !== undefined) mem.manufacturer = String(manufacturer || '').trim();
        if (associatedDeviceId !== undefined || associatedDevice !== undefined) {
          const rawDev = String(associatedDeviceId ?? associatedDevice ?? '').trim();
          mem.associatedDeviceId = rawDev && rawDev !== 'Unassigned' && rawDev !== 'Not assigned' ? rawDev : null;
        }
        return reply.send({ statusCode: 200, source: 'InMemoryFallback', message: `Instrument ${id} updated.`, instrument: mem });
      }
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: getErrMsg(err) });
    }
  });

  // 4. Delete instrument
  fastify.delete('/api/instruments/:id', { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
    const { id } = req.params;
    try {
      const instrument = await findInstrumentByIdOrCode(Instrument, id);
      if (!instrument) {
        return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: `Instrument ${id} not found.` });
      }
      const instKey = instrument.instrumentCode || String(instrument.id);
      await DataloggerChannel.update({ instrumentId: null }, { where: { instrumentId: { [Op.in]: [...new Set([String(instrument.id), instKey])] } } }).catch(() => {});
      await instrument.destroy();
      deleteSensorMetadata(instKey).catch(() => {});
      return reply.send({ statusCode: 200, message: `Instrument ${id} deleted.` });
    } catch (err) {
      if (isDbConnectionError(err)) {
        memInstruments.delete(id);
        return reply.send({ statusCode: 200, source: 'InMemoryFallback', message: `Instrument ${id} deleted.` });
      }
      return reply.status(500).send({ statusCode: 500, error: 'Internal Server Error', message: getErrMsg(err) });
    }
  });

  // 5. Get datalogger channels (returns only existing channels; none are auto-created)
  fastify.get('/api/dataloggers/:deviceId/channels', { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
    const { deviceId } = req.params;
    try {
      const device = await findDeviceByIdOrCode(Device, deviceId);
      const deviceKeys = device
        ? [...new Set([String(device.id), device.deviceCode].filter(Boolean))]
        : [String(deviceId)];

      const channels = await DataloggerChannel.findAll({
        where: { dataloggerDeviceId: { [Op.in]: deviceKeys } },
        order: [['id', 'ASC']],
      });

      return reply.send({ statusCode: 200, deviceId: device?.deviceCode || deviceId, channels });
    } catch (err) {
      if (isDbConnectionError(err)) {
        return reply.send({ statusCode: 200, source: 'InMemoryFallback', deviceId, channels: getOrCreateMemChannels(deviceId) });
      }
      return reply.status(500).send({ statusCode: 500, error: 'Internal Server Error', message: getErrMsg(err) });
    }
  });

  // 6. Bulk-update datalogger channel mappings
  fastify.put('/api/dataloggers/:deviceId/channels', { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
    const { deviceId } = req.params;
    const { channels = [] } = req.body || {};
    if (!Array.isArray(channels)) {
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: 'channels array is required.' });
    }

    try {
      const device = await findDeviceByIdOrCode(Device, deviceId);
      const resolvedDeviceId = device?.deviceCode || String(deviceId);
      const deviceKeys = device
        ? [...new Set([String(device.id), device.deviceCode].filter(Boolean))]
        : [String(deviceId)];

      const previousChannels = await DataloggerChannel.findAll({
        where: { dataloggerDeviceId: { [Op.in]: deviceKeys } },
      });
      const previouslyAssignedIds = new Set(
        previousChannels.map(c => c.instrumentId).filter(Boolean)
      );
      const newlyAssignedIds = new Set();

      for (const ch of channels) {
        const channelCode = ch.channelCode || ch.channel;
        if (!channelCode) continue;
        const rawInstId = ch.instrumentId && ch.instrumentId !== 'Unassigned' ? String(ch.instrumentId).trim() : null;
        const matchedInst = rawInstId ? await findInstrumentByIdOrCode(Instrument, rawInstId) : null;
        const instId = matchedInst ? (matchedInst.instrumentCode || String(matchedInst.id)) : rawInstId;
        const resolvedInterface = instId ? (ch.interfaceType || 'Vibrating wire') : null;
        if (instId) newlyAssignedIds.add(instId);

        const [row, created] = await DataloggerChannel.findOrCreate({
          where: { dataloggerDeviceId: resolvedDeviceId, channelCode },
          defaults: {
            dataloggerDeviceId: resolvedDeviceId,
            channelCode,
            interfaceType: resolvedInterface,
            instrumentId: instId,
          },
        });
        if (!created) {
          await row.update({
            instrumentId: instId,
            interfaceType: resolvedInterface,
          });
        }

        if (matchedInst) {
          await matchedInst.update({
            associatedDeviceId: resolvedDeviceId,
            status: matchedInst.status === 'REGISTERED' ? 'MAPPED' : matchedInst.status,
          }).catch(() => {});
        }
      }

      // Clear associatedDeviceId for any instrument unassigned from this datalogger
      for (const oldId of previouslyAssignedIds) {
        if (!newlyAssignedIds.has(oldId)) {
          const oldInst = await findInstrumentByIdOrCode(Instrument, oldId);
          if (oldInst && deviceKeys.includes(String(oldInst.associatedDeviceId))) {
            await oldInst.update({
              associatedDeviceId: null,
              status: oldInst.status === 'MAPPED' ? 'REGISTERED' : oldInst.status,
            }).catch(() => {});
          }
        }
      }

      const updated = await DataloggerChannel.findAll({
        where: { dataloggerDeviceId: resolvedDeviceId },
        order: [['id', 'ASC']],
      });
      setGatewayChannelsMetadata(resolvedDeviceId, updated.map(c => (c.toJSON ? c.toJSON() : c))).catch(() => {});
      return reply.send({ statusCode: 200, message: 'Channel mappings saved.', channels: updated });
    } catch (err) {
      if (isDbConnectionError(err)) {
        const existing = getOrCreateMemChannels(deviceId);
        for (const ch of channels) {
          const code = ch.channelCode || ch.channel;
          if (!code) continue;
          let target = existing.find(c => c.channelCode === code);
          if (!target) {
            target = {
              id: existing.length + 1,
              dataloggerDeviceId: deviceId,
              channelCode: code,
              interfaceType: null,
              instrumentId: null,
            };
            existing.push(target);
          }
          target.instrumentId = ch.instrumentId && ch.instrumentId !== 'Unassigned' ? String(ch.instrumentId).trim() : null;
          target.interfaceType = target.instrumentId ? (ch.interfaceType || 'Vibrating wire') : null;
        }
        return reply.send({ statusCode: 200, source: 'InMemoryFallback', message: 'Channel mappings saved (in-memory).', channels: existing });
      }
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: getErrMsg(err) });
    }
  });

  // 7. Save calibration & engineering unit profile
  fastify.put('/api/instruments/:id/calibration', { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
    const { id } = req.params;
    const {
      rawUnit = 'Hz',
      engineeringUnit = 'kPa',
      method = 'Manufacturer formula',
      zeroReading = '0.0',
      coefficients = '',
      tempCorrection = 'Disabled',
      calibrationDate = new Date().toISOString().slice(0, 10),
    } = req.body || {};

    try {
      const instrument = await findInstrumentByIdOrCode(Instrument, id);
      if (!instrument) {
        return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: `Instrument ${id} not found.` });
      }

      const instKey = instrument.instrumentCode || String(instrument.id);
      const calibratedBy = req.user?.fullName || req.user?.username || 'Engineer';
      const [cal, created] = await InstrumentCalibration.findOrCreate({
        where: { instrumentId: instKey },
        defaults: {
          instrumentId: instKey,
          rawUnit,
          engineeringUnit,
          method,
          zeroReading: String(zeroReading),
          coefficients: typeof coefficients === 'string' ? coefficients : JSON.stringify(coefficients),
          tempCorrection,
          calibrationDate,
          calibratedBy,
        },
      });
      if (!created) {
        await cal.update({
          rawUnit,
          engineeringUnit,
          method,
          zeroReading: String(zeroReading),
          coefficients: typeof coefficients === 'string' ? coefficients : JSON.stringify(coefficients),
          tempCorrection,
          calibrationDate,
          calibratedBy,
        });
      }

      if (['REGISTERED', 'MAPPED'].includes(instrument.status)) {
        await instrument.update({ status: 'CALIBRATED' });
      }

      return reply.send({ statusCode: 200, message: `Calibration saved for ${id}.`, calibration: cal });
    } catch (err) {
      if (isDbConnectionError(err)) {
        const mem = memInstruments.get(id);
        if (!mem) return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: `Instrument ${id} not found.` });
        mem.calibration = { instrumentId: id, rawUnit, engineeringUnit, method, zeroReading: String(zeroReading), coefficients, tempCorrection, calibrationDate };
        return reply.send({ statusCode: 200, source: 'InMemoryFallback', message: `Calibration saved for ${id}.`, calibration: mem.calibration });
      }
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: getErrMsg(err) });
    }
  });

  // 8. Save installation & georeferenced position
  fastify.put('/api/instruments/:id/installation', { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
    const { id } = req.params;
    const {
      siteZone = '',
      chainage = '',
      depthM = '',
      latitude,
      longitude,
      elevationM = '',
      installationDate = new Date().toISOString().slice(0, 10),
      photoUrls,
      associatedDeviceId,
      dataloggerDeviceId,
    } = req.body || {};

    const latNum = latitude !== '' && latitude !== null && latitude !== undefined && !isNaN(parseFloat(latitude))
      ? parseFloat(latitude)
      : null;
    const lngNum = longitude !== '' && longitude !== null && longitude !== undefined && !isNaN(parseFloat(longitude))
      ? parseFloat(longitude)
      : null;

    try {
      const instrument = await findInstrumentByIdOrCode(Instrument, id);
      if (!instrument) {
        return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: `Instrument ${id} not found.` });
      }

      const instKey = instrument.instrumentCode || String(instrument.id);
      const existingInstall = await InstrumentInstallation.findOne({
        where: { instrumentId: { [Op.in]: [...new Set([instKey, String(instrument.id)])] } },
      });
      let instRecord = existingInstall;
      if (instRecord) {
        await instRecord.update({
          instrumentId: instKey,
          siteZone,
          chainage,
          depthM: String(depthM ?? ''),
          latitude: latNum,
          longitude: lngNum,
          elevationM: String(elevationM ?? ''),
          installationDate,
          ...(Array.isArray(photoUrls) ? { photoUrls } : {}),
        });
      } else {
        instRecord = await InstrumentInstallation.create({
          instrumentId: instKey,
          siteZone,
          chainage,
          depthM: String(depthM ?? ''),
          latitude: latNum,
          longitude: lngNum,
          elevationM: String(elevationM ?? ''),
          installationDate,
          photoUrls: Array.isArray(photoUrls) ? photoUrls : [],
        });
      }

      const instUpdates = {};
      if (latNum !== null) instUpdates.latitude = latNum;
      if (lngNum !== null) instUpdates.longitude = lngNum;
      const incomingDev = String(associatedDeviceId ?? dataloggerDeviceId ?? '').trim();
      if (incomingDev && !instrument.associatedDeviceId) {
        instUpdates.associatedDeviceId = incomingDev;
      }
      if (['REGISTERED', 'MAPPED', 'CALIBRATED'].includes(instrument.status)) {
        instUpdates.status = 'INSTALLED';
      }
      if (Object.keys(instUpdates).length > 0) {
        await instrument.update(instUpdates);
      }

      return reply.send({ statusCode: 200, message: `Installation saved for ${id}.`, installation: instRecord });
    } catch (err) {
      if (isDbConnectionError(err)) {
        const mem = memInstruments.get(id);
        if (!mem) return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: `Instrument ${id} not found.` });
        mem.installation = { instrumentId: id, siteZone, chainage, depthM: String(depthM ?? ''), latitude: latNum, longitude: lngNum, elevationM: String(elevationM ?? ''), installationDate };
        if (latNum !== null) mem.latitude = latNum;
        if (lngNum !== null) mem.longitude = lngNum;
        return reply.send({ statusCode: 200, source: 'InMemoryFallback', message: `Installation saved for ${id}.`, installation: mem.installation });
      }
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: getErrMsg(err) });
    }
  });

  // 9. Update equipment (device) coordinates
  fastify.put('/api/equipment/:deviceId/location', { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
    const { deviceId } = req.params;
    const { latitude, longitude } = req.body || {};
    const latNum = parseFloat(latitude);
    const lngNum = parseFloat(longitude);
    if (isNaN(latNum) || isNaN(lngNum)) {
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: 'Valid latitude and longitude are required.' });
    }

    try {
      const device = await findDeviceByIdOrCode(Device, deviceId);
      if (!device) {
        return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: `Device ${deviceId} not found.` });
      }

      await device.update({ latitude: latNum, longitude: lngNum });
      invalidateDevicesCache();
      return reply.send({ statusCode: 200, message: `Coordinates saved for ${deviceId}.`, device });
    } catch (err) {
      if (isDbConnectionError(err)) {
        memEquipmentLocations.set(deviceId, { deviceId, latitude: latNum, longitude: lngNum });
        return reply.send({ statusCode: 200, source: 'InMemoryFallback', message: `Coordinates saved for ${deviceId} (in-memory).`, device: { id: deviceId, latitude: latNum, longitude: lngNum } });
      }
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: getErrMsg(err) });
    }
  });

  // 10. Get commissioning checklist for an instrument
  fastify.get('/api/instruments/:id/commissioning', { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
    const { id } = req.params;
    try {
      const instrument = await findInstrumentByIdOrCode(Instrument, id);
      if (!instrument) {
        return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: `Instrument ${id} not found.` });
      }
      const instKey = instrument.instrumentCode || String(instrument.id);
      const checklist = await ensureChecklist(instKey);
      return reply.send({ statusCode: 200, instrumentId: instKey, status: instrument.status, checklist });
    } catch (err) {
      if (isDbConnectionError(err)) {
        const mem = memInstruments.get(id);
        if (!mem) return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: `Instrument ${id} not found.` });
        return reply.send({ statusCode: 200, source: 'InMemoryFallback', instrumentId: id, status: mem.status, checklist: mem.commissioningChecks || [] });
      }
      return reply.status(500).send({ statusCode: 500, error: 'Internal Server Error', message: getErrMsg(err) });
    }
  });

  // 11. Submit commissioning checklist confirmations
  fastify.post('/api/instruments/:id/commissioning', { preHandler: [authenticate(fastify), tenantScopeGuard()] }, async (req, reply) => {
    const { id } = req.params;
    const { checks = [] } = req.body || {};

    try {
      const instrument = await findInstrumentByIdOrCode(Instrument, id);
      if (!instrument) {
        return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: `Instrument ${id} not found.` });
      }

      const instKey = instrument.instrumentCode || String(instrument.id);
      await ensureChecklist(instKey);
      const actor = req.user?.fullName || req.user?.username || 'Engineer';
      const now = new Date();

      for (const item of checks) {
        const key = item.checkKey || item.id;
        if (!key) continue;
        const confirmed = Boolean(item.confirmed);
        await CommissioningChecklist.update(
          {
            confirmed,
            confirmedBy: confirmed ? actor : null,
            confirmedAt: confirmed ? now : null,
          },
          { where: { instrumentId: instKey, checkKey: key } }
        );
      }

      const updatedChecklist = await CommissioningChecklist.findAll({
        where: { instrumentId: instKey },
        order: [['id', 'ASC']],
      });

      const allConfirmed = updatedChecklist.length > 0 && updatedChecklist.every(c => c.confirmed);
      if (allConfirmed) {
        await instrument.update({ status: 'COMMISSIONED' });
      }

      return reply.send({
        statusCode: 200,
        message: allConfirmed ? `Instrument ${id} commissioned.` : `Commissioning checklist saved for ${id}.`,
        status: allConfirmed ? 'COMMISSIONED' : instrument.status,
        checklist: updatedChecklist,
      });
    } catch (err) {
      if (isDbConnectionError(err)) {
        const mem = memInstruments.get(id);
        if (!mem) return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: `Instrument ${id} not found.` });
        mem.commissioningChecks = (mem.commissioningChecks || DEFAULT_CHECKS).map(c => {
          const match = checks.find(x => (x.checkKey || x.id) === c.checkKey);
          return match ? { ...c, confirmed: Boolean(match.confirmed) } : c;
        });
        const allConfirmed = mem.commissioningChecks.every(c => c.confirmed);
        if (allConfirmed) mem.status = 'COMMISSIONED';
        return reply.send({
          statusCode: 200,
          source: 'InMemoryFallback',
          message: allConfirmed ? `Instrument ${id} commissioned (in-memory).` : `Commissioning checklist saved for ${id} (in-memory).`,
          status: mem.status,
          checklist: mem.commissioningChecks,
        });
      }
      return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: getErrMsg(err) });
    }
  });
}
