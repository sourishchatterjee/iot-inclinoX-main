import bcrypt from 'bcryptjs';
import { sequelize } from './sequelize.js';
import { User, AssetType, SensorType, InstrumentType } from '../models/index.js';
import { DEFAULT_ASSET_TYPES } from '../constants/assetTypes.js';
import { DEFAULT_SENSOR_TYPES } from '../constants/sensorTypes.js';
import { DEFAULT_INSTRUMENT_TYPES } from '../constants/instrumentTypes.js';
import { seedSmartWallDemoData } from '../scripts/seedSmartWallData.js';

export async function bootstrapOrmData() {
  try {
    // Automatic ORM schema migration across all Sequelize models (no manual SQL ALTERs)
    for (const model of Object.values(sequelize.models)) {
      try {
        await model.sync({ alter: true });
      } catch (syncErr) {
        await model.sync().catch(() => {});
        console.warn(`⚠️ ORM alter skipped for ${model.getTableName()}: ${syncErr.message}`);
      }
    }
    // Ensure integer primary keys with autoIncrement retain a sequence default
    for (const tbl of ['devices', 'instruments', 'sites', 'structures', 'monitored_zones']) {
      try {
        const [cols] = await sequelize.query(`
          SELECT data_type, column_default
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = '${tbl}' AND column_name = 'id'
          LIMIT 1;
        `);
        const col = cols?.[0];
        if (col && (col.data_type === 'integer' || col.data_type === 'bigint') && !col.column_default) {
          const seqName = `${tbl}_id_seq`;
          await sequelize.query(`
            CREATE SEQUENCE IF NOT EXISTS ${seqName};
            SELECT setval('${seqName}', COALESCE((SELECT MAX(id) FROM ${tbl}), 0) + 1, false);
            ALTER TABLE ${tbl} ALTER COLUMN id SET DEFAULT nextval('${seqName}');
          `);
        }
      } catch (_) {}
    }

    // Drop legacy FK constraints from string-keyed associations (now constraints: false in Sequelize)
    const legacyFkDrops = [
      ['devices', 'devices_structureId_fkey'],
      ['devices', 'devices_siteId_fkey'],
      ['incidents', 'incidents_structureId_fkey'],
      ['incidents', 'incidents_siteId_fkey'],
      ['incidents', 'incidents_deviceId_fkey'],
      ['instruments', 'instruments_associatedDeviceId_fkey'],
      ['instruments', 'instruments_siteId_fkey'],
      ['datalogger_channels', 'datalogger_channels_dataloggerDeviceId_fkey'],
      ['datalogger_channels', 'datalogger_channels_instrumentId_fkey'],
      ['instrument_calibrations', 'instrument_calibrations_instrumentId_fkey'],
      ['instrument_installations', 'instrument_installations_instrumentId_fkey'],
      ['commissioning_checklists', 'commissioning_checklists_instrumentId_fkey'],
      ['users', 'users_siteId_fkey'],
      ['monitored_zones', 'monitored_zones_siteId_fkey'],
    ];
    for (const [tbl, fkName] of legacyFkDrops) {
      await sequelize.query(`ALTER TABLE IF EXISTS "${tbl}" DROP CONSTRAINT IF EXISTS "${fkName}";`).catch(() => {});
    }
    console.log('✅ Sequelize ORM automatic schema sync/migration completed.');

    // Clean up any legacy superadmin email via ORM
    await User.update(
      { email: 'superadmin@techavo.in' },
      { where: { email: 'superadmin@tiltmeter.io' } }
    ).catch(() => {});

    // Ensure root Super Administrator exists if no users are registered
    const userCount = await User.count();
    if (userCount === 0) {
      const salt = await bcrypt.genSalt(10);
      const superadminHash = await bcrypt.hash('superadmin123', salt);
      await User.create({
        username: 'superadmin',
        passwordHash: superadminHash,
        email: 'superadmin@techavo.in',
        role: 'SUPER_ADMIN',
        fullName: 'Super Administrator',
        scopeType: 'ALL',
        status: 'ACTIVE',
      });
      console.log('🔑 Created initial Super Administrator account: superadmin / superadmin123');
    }

    // Ensure default disaster-management Asset Types exist via ORM
    for (const at of DEFAULT_ASSET_TYPES) {
      await AssetType.findOrCreate({
        where: { type: at.type },
        defaults: {
          assetCategory: at.assetCategory,
          hazardType: at.hazardType,
          color: at.color,
          icon: at.icon,
          description: at.description,
          isActive: true,
        },
      });
    }

    // Ensure default disaster-management Sensor Types exist via ORM
    for (const st of DEFAULT_SENSOR_TYPES) {
      const [record] = await SensorType.findOrCreate({
        where: { type: st.type },
        defaults: {
          deviceCategory: st.deviceCategory || 'Datalogger',
          parameterName: st.parameterName,
          unit: st.unit,
          rawUnit: st.rawUnit,
          defaultWarning: st.defaultWarning,
          defaultCritical: st.defaultCritical,
          color: st.color,
          description: st.description,
          isActive: true,
        },
      });
      if (record && !record.deviceCategory && st.deviceCategory) {
        await record.update({ deviceCategory: st.deviceCategory }).catch(() => {});
      }
    }

    // Ensure default Instrument Types exist via ORM
    for (const it of DEFAULT_INSTRUMENT_TYPES) {
      const [record] = await InstrumentType.findOrCreate({
        where: { type: it.type },
        defaults: {
          label: it.label || it.type,
          deviceCategory: it.deviceCategory || 'Datalogger',
          sensorType: it.sensorType || null,
          icon: it.icon || 'gauge',
          color: it.color || '#0ea5e9',
          rawUnit: it.rawUnit || 'Hz',
          engUnit: it.engUnit || 'unit',
          compatibleInterfaces: it.compatibleInterfaces || [],
          description: it.description || '',
          isActive: true,
        },
      });
      if (record && !record.sensorType && (it.deviceCategory || it.sensorType)) {
        await record.update({
          deviceCategory: it.deviceCategory || record.deviceCategory || 'Datalogger',
          sensorType: it.sensorType || record.sensorType || null,
        }).catch(() => {});
      }
    }

    // Seed Techfab SmartWall Organizations -> Projects -> Locations -> Designs automatically on empty DB
    const seedRes = await seedSmartWallDemoData({ onlyIfEmptyOrgs: true });
    if (!seedRes?.skipped) {
      console.log('✅ Auto-seeded Techfab SmartWall demo data:', seedRes);
    }
  } catch (err) {
    console.error('❌ Error during ORM bootstrap:', err.message);
  }
}

