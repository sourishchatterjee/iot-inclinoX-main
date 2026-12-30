import { Op } from 'sequelize';

export function isNumericId(val) {
  return /^\d+$/.test(String(val ?? '').trim());
}

export async function findSiteByIdOrCode(Site, idOrCode, options = {}) {
  if (idOrCode === null || idOrCode === undefined || idOrCode === '') return null;
  const raw = String(idOrCode).trim();
  if (isNumericId(raw)) {
    const byPk = await Site.findByPk(Number(raw), options).catch(() => null);
    if (byPk) return byPk;
  }
  return await Site.findOne({
    where: { [Op.or]: [{ siteId: raw }, { code: raw }, { name: raw }] },
    ...options,
  }).catch(() => null);
}

export async function findZoneByIdOrCode(MonitoredZone, idOrCode, options = {}) {
  if (idOrCode === null || idOrCode === undefined || idOrCode === '') return null;
  const raw = String(idOrCode).trim();
  if (isNumericId(raw)) {
    const byPk = await MonitoredZone.findByPk(Number(raw), options).catch(() => null);
    if (byPk) return byPk;
  }
  return await MonitoredZone.findOne({
    where: { [Op.or]: [{ code: raw }, { name: raw }] },
    ...options,
  }).catch(() => null);
}

export async function findDeviceByIdOrCode(Device, idOrCode, options = {}) {
  if (idOrCode === null || idOrCode === undefined || idOrCode === '') return null;
  const raw = String(idOrCode).trim();
  if (isNumericId(raw)) {
    const byPk = await Device.findByPk(Number(raw), options).catch(() => null);
    if (byPk) return byPk;
  }
  const byFields = await Device.findOne({
    where: {
      [Op.or]: [
        { deviceCode: raw },
        { deviceCode: raw.toUpperCase() },
        { serialNumber: raw },
        { name: raw },
      ],
    },
    ...options,
  }).catch(() => null);
  if (byFields) return byFields;

  // Fallback for legacy string primary keys (e.g. 'ABCDEF-102') even if column/model is integer vs text
  return await Device.findOne({
    where: Device.sequelize.where(
      Device.sequelize.cast(Device.sequelize.col('Device.id'), 'TEXT'),
      raw
    ),
    ...options,
  }).catch(() => null);
}

export async function resolveLegacyOrSerialId(Model, tableName, cleanCode) {
  try {
    const seq = Model?.sequelize;
    if (!seq) return undefined;
    const [rows] = await seq.query(
      `SELECT data_type, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = :tableName AND column_name = 'id'
       LIMIT 1;`,
      { replacements: { tableName } }
    );
    const col = rows?.[0];
    if (!col) return undefined;

    if (col.data_type === 'character varying' || col.data_type === 'text') {
      return cleanCode;
    }

    if (!col.column_default) {
      const seqName = `${tableName}_id_seq`;
      await seq.query(`
        CREATE SEQUENCE IF NOT EXISTS ${seqName};
        SELECT setval('${seqName}', COALESCE((SELECT MAX(id) FROM ${tableName}), 0) + 1, false);
        ALTER TABLE ${tableName} ALTER COLUMN id SET DEFAULT nextval('${seqName}');
      `);
    }
  } catch (err) {
    console.warn(`[resolveLegacyOrSerialId ${tableName} notice]:`, err.message);
  }
  return undefined;
}

export async function findInstrumentByIdOrCode(Instrument, idOrCode, options = {}) {
  if (idOrCode === null || idOrCode === undefined || idOrCode === '') return null;
  const raw = String(idOrCode).trim();
  if (isNumericId(raw)) {
    const byPk = await Instrument.findByPk(Number(raw), options).catch(() => null);
    if (byPk) return byPk;
  }
  const byFields = await Instrument.findOne({
    where: {
      [Op.or]: [
        { instrumentCode: raw },
        { instrumentCode: raw.toUpperCase() },
        { serialNumber: raw },
      ],
    },
    ...options,
  }).catch(() => null);
  if (byFields) return byFields;

  return await Instrument.findOne({
    where: Instrument.sequelize.where(
      Instrument.sequelize.cast(Instrument.sequelize.col('Instrument.id'), 'TEXT'),
      raw
    ),
    ...options,
  }).catch(() => null);
}

