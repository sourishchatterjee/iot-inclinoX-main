import dotenv from 'dotenv';
import pkg from 'pg';
import { LAND_DISPLACEMENT_SEED } from './landDisplacementSeedData.js';

dotenv.config();

const { Pool } = pkg;

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5533', 10),
  database: process.env.DB_NAME || 'techfabrswall_db',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgrespassword',
});

const CLEAN_OTHERS = process.argv.includes('--clean') || process.env.CLEAN_OTHERS === 'true';

async function runLandDisplacementSeed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (CLEAN_OTHERS) {
      const del = async (sql, params = []) => {
        await client.query('SAVEPOINT sp_del');
        try {
          const r = await client.query(sql, params);
          await client.query('RELEASE SAVEPOINT sp_del');
          return r.rowCount || 0;
        } catch (err) {
          await client.query('ROLLBACK TO SAVEPOINT sp_del');
          return 0;
        }
      };
      await del(`DELETE FROM telemetry_records WHERE "deviceId" NOT LIKE 'LD-%'`);
      await del(`DELETE FROM raw_telemetry_data WHERE "deviceId" NOT LIKE 'LD-%'`);
      await del(`DELETE FROM sensor_readings WHERE "instrumentId" NOT LIKE 'LD-%' AND "deviceId" NOT LIKE 'LD-%'`);
      await del(`DELETE FROM alerts WHERE "deviceId" IS NOT NULL AND "deviceId" NOT LIKE 'LD-%'`);
      await del(`DELETE FROM alert_rules WHERE "organizationId" NOT IN (SELECT id FROM organizations WHERE code = 'NLSSA-LAND')`);
      await del(`DELETE FROM datalogger_channels WHERE "dataloggerDeviceId" NOT LIKE 'LD-%'`);
      await del(`DELETE FROM instrument_calibrations WHERE "instrumentId" NOT LIKE 'LD-%'`);
      await del(`DELETE FROM instrument_installations WHERE "instrumentId" NOT LIKE 'LD-%'`);
      await del(`DELETE FROM commissioning_checklists WHERE "instrumentId" NOT LIKE 'LD-%'`);
      await del(`DELETE FROM instruments WHERE "instrumentCode" NOT LIKE 'LD-%'`);
      await del(`DELETE FROM devices WHERE "deviceCode" NOT LIKE 'LD-%'`);
      await del(`DELETE FROM monitored_zones WHERE code NOT LIKE 'ZONE-LD-%'`);
      await del(`DELETE FROM sites WHERE "siteId" NOT LIKE 'SITE-LD-%'`);
      await del(`DELETE FROM projects WHERE code != 'LAND-DISP-2026'`);
      await del(`DELETE FROM organizations WHERE code != 'NLSSA-LAND'`);
      console.log('🧹 Cleaned all non-Land-Displacement monitoring data.');
    }

    // Sync serial sequences safely
    await client.query(`SELECT setval(pg_get_serial_sequence('organizations', 'id'), COALESCE((SELECT MAX(id) FROM organizations), 1), true);`);
    await client.query(`SELECT setval(pg_get_serial_sequence('projects', 'id'), COALESCE((SELECT MAX(id) FROM projects), 1), true);`);

    // 1. Organization
    const org = LAND_DISPLACEMENT_SEED.organization;
    let orgRes = await client.query(`SELECT id FROM organizations WHERE code = $1 LIMIT 1`, [org.code]);
    let organizationId;
    if (orgRes.rows.length > 0) {
      organizationId = orgRes.rows[0].id;
      await client.query(
        `UPDATE organizations SET name = $1, description = $2, address = $3, "contactEmail" = $4, status = $5, "updatedAt" = NOW() WHERE id = $6`,
        [org.name, org.description, org.address, org.contactEmail, org.status, organizationId]
      );
    } else {
      orgRes = await client.query(
        `INSERT INTO organizations (name, code, description, address, "contactEmail", type, status, "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW()) RETURNING id`,
        [org.name, org.code, org.description, org.address, org.contactEmail, org.type, org.status]
      );
      organizationId = orgRes.rows[0].id;
    }

    // 2. Project
    const proj = LAND_DISPLACEMENT_SEED.project;
    let projRes = await client.query(`SELECT id FROM projects WHERE code = $1 LIMIT 1`, [proj.code]);
    let projectId;
    if (projRes.rows.length > 0) {
      projectId = projRes.rows[0].id;
      await client.query(
        `UPDATE projects SET "organizationId" = $1, name = $2, location = $3, description = $4, budget = $5, status = $6, "updatedAt" = NOW() WHERE id = $7`,
        [organizationId, proj.name, proj.location, proj.description, proj.budget, proj.status, projectId]
      );
    } else {
      projRes = await client.query(
        `INSERT INTO projects ("organizationId", name, code, location, description, budget, status, "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW()) RETURNING id`,
        [organizationId, proj.name, proj.code, proj.location, proj.description, proj.budget, proj.status]
      );
      projectId = projRes.rows[0].id;
    }

    // 3. Sites (Locations)
    for (const s of LAND_DISPLACEMENT_SEED.sites) {
      await client.query(
        `INSERT INTO sites ("siteId", "organizationId", "projectId", name, code, address, location, latitude, longitude, elevation, "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
         ON CONFLICT ("siteId") DO UPDATE SET
           "organizationId" = EXCLUDED."organizationId",
           "projectId" = EXCLUDED."projectId",
           name = EXCLUDED.name,
           code = EXCLUDED.code,
           address = EXCLUDED.address,
           location = EXCLUDED.location,
           latitude = EXCLUDED.latitude,
           longitude = EXCLUDED.longitude,
           elevation = EXCLUDED.elevation,
           "updatedAt" = NOW()`,
        [s.id, organizationId, projectId, s.name, s.code, s.address, s.location, s.latitude, s.longitude, s.elevation]
      );
    }

    // 4. Multiple Monitored Zones
    for (const z of LAND_DISPLACEMENT_SEED.zones) {
      await client.query(
        `INSERT INTO monitored_zones ("organizationId", "projectId", "siteId", name, code, type, "assetCategory", "hazardType", latitude, longitude, "heightElevation", description, polygon, "polygonColor", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, NOW(), NOW())
         ON CONFLICT (code) DO UPDATE SET
           "organizationId" = EXCLUDED."organizationId",
           "projectId" = EXCLUDED."projectId",
           "siteId" = EXCLUDED."siteId",
           name = EXCLUDED.name,
           type = EXCLUDED.type,
           "assetCategory" = EXCLUDED."assetCategory",
           "hazardType" = EXCLUDED."hazardType",
           latitude = EXCLUDED.latitude,
           longitude = EXCLUDED.longitude,
           "heightElevation" = EXCLUDED."heightElevation",
           description = EXCLUDED.description,
           polygon = EXCLUDED.polygon,
           "polygonColor" = EXCLUDED."polygonColor",
           "updatedAt" = NOW()`,
        [
          organizationId,
          projectId,
          z.siteId,
          z.name,
          z.id,
          z.type,
          z.assetCategory,
          z.hazardType,
          z.latitude,
          z.longitude,
          z.heightElevation,
          z.description,
          JSON.stringify(z.polygon),
          z.polygonColor,
        ]
      );
    }

    // 5. Devices & Gateways under each Zone
    for (const d of LAND_DISPLACEMENT_SEED.devices) {
      const resTilt = Number(Math.hypot(d.baseTiltX, d.baseTiltY).toFixed(4));
      const totDisp = Number(Math.hypot(d.baseDispX, d.baseDispY).toFixed(3));
      const batteryLabel = `${d.batteryVoltage} V`;
      const signalLabel = `${d.rssi} dBm (${d.csq} CSQ)`;

      await client.query(
        `INSERT INTO devices (
           "deviceCode", "organizationId", "projectId", "siteId", "structureId", name, "serialNumber", status,
           battery, "signalStrength", temperature, "xTilt", "yTilt", "resultantTilt",
           "xDisplacement", "yDisplacement", "totalDisplacement", latitude, longitude, elevation,
           category, "deviceModel", "communicationType", "lastSeen", "createdAt", "updatedAt"
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, 'ONLINE',
           $8, $9, $10, $11, $12, $13,
           $14, $15, $16, $17, $18, $19,
           $20, $21, $22, NOW(), NOW(), NOW()
         )
         ON CONFLICT ("deviceCode") DO UPDATE SET
           "organizationId" = EXCLUDED."organizationId",
           "projectId" = EXCLUDED."projectId",
           "siteId" = EXCLUDED."siteId",
           "structureId" = EXCLUDED."structureId",
           name = EXCLUDED.name,
           "serialNumber" = EXCLUDED."serialNumber",
           status = 'ONLINE',
           battery = EXCLUDED.battery,
           "signalStrength" = EXCLUDED."signalStrength",
           temperature = EXCLUDED.temperature,
           "xTilt" = EXCLUDED."xTilt",
           "yTilt" = EXCLUDED."yTilt",
           "resultantTilt" = EXCLUDED."resultantTilt",
           "xDisplacement" = EXCLUDED."xDisplacement",
           "yDisplacement" = EXCLUDED."yDisplacement",
           "totalDisplacement" = EXCLUDED."totalDisplacement",
           latitude = EXCLUDED.latitude,
           longitude = EXCLUDED.longitude,
           elevation = EXCLUDED.elevation,
           category = EXCLUDED.category,
           "deviceModel" = EXCLUDED."deviceModel",
           "communicationType" = EXCLUDED."communicationType",
           "lastSeen" = NOW(),
           "updatedAt" = NOW()`,
        [
          d.id, organizationId, projectId, d.siteId, d.structureId, d.name, d.serialNumber,
          batteryLabel, signalLabel, d.baseTemp, d.baseTiltX, d.baseTiltY, resTilt,
          d.baseDispX, d.baseDispY, totDisp, d.latitude, d.longitude, d.elevation,
          d.category, d.deviceModel, d.communicationType,
        ]
      );
    }

    // 6. Instruments & Datalogger Channel Mappings
    for (const inst of LAND_DISPLACEMENT_SEED.instruments) {
      await client.query(
        `INSERT INTO instruments (
           "instrumentCode", "organizationId", "projectId", "siteId", "instrumentType", "serialNumber",
           manufacturer, "associatedDeviceId", latitude, longitude, thresholds, status,
           "lastValue", "lastRawValue", "lastUnit", "lastRawUnit", "lastReadingAt", "alarmActive",
           "createdAt", "updatedAt"
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           $7, $8, $9, $10, $11::jsonb, 'COMMISSIONED',
           $12, $12, $13, $14, NOW(), false,
           NOW(), NOW()
         )
         ON CONFLICT ("instrumentCode") DO UPDATE SET
           "organizationId" = EXCLUDED."organizationId",
           "projectId" = EXCLUDED."projectId",
           "siteId" = EXCLUDED."siteId",
           "instrumentType" = EXCLUDED."instrumentType",
           "serialNumber" = EXCLUDED."serialNumber",
           manufacturer = EXCLUDED.manufacturer,
           "associatedDeviceId" = EXCLUDED."associatedDeviceId",
           latitude = EXCLUDED.latitude,
           longitude = EXCLUDED.longitude,
           thresholds = EXCLUDED.thresholds,
           status = 'COMMISSIONED',
           "lastValue" = EXCLUDED."lastValue",
           "lastRawValue" = EXCLUDED."lastRawValue",
           "lastUnit" = EXCLUDED."lastUnit",
           "lastRawUnit" = EXCLUDED."lastRawUnit",
           "lastReadingAt" = NOW(),
           "updatedAt" = NOW()`,
        [
          inst.id, organizationId, projectId, inst.siteId, inst.instrumentType, inst.serialNumber,
          inst.manufacturer, inst.associatedDeviceId, inst.latitude, inst.longitude,
          JSON.stringify({ warning: inst.warning, critical: inst.critical, unit: inst.unit }),
          inst.baseValue, inst.unit, inst.rawUnit,
        ]
      );

      await client.query(
        `INSERT INTO datalogger_channels ("dataloggerDeviceId", "channelCode", "interfaceType", "instrumentId", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, NOW(), NOW())
         ON CONFLICT ("dataloggerDeviceId", "channelCode") DO UPDATE SET
           "interfaceType" = EXCLUDED."interfaceType",
           "instrumentId" = EXCLUDED."instrumentId",
           "updatedAt" = NOW()`,
        [inst.associatedDeviceId, inst.channelCode, inst.interfaceType, inst.id]
      );
    }

    await client.query('COMMIT');
    console.log('===============================================================');
    console.log('✅ Land Displacement Seed Completed (Joshimath, Uttarakhand)');
    console.log(`   Organization ID : ${organizationId} (${org.name})`);
    console.log(`   Project ID      : ${projectId} (${proj.name})`);
    console.log(`   Sites           : ${LAND_DISPLACEMENT_SEED.sites.length}`);
    console.log(`   Monitored Zones : ${LAND_DISPLACEMENT_SEED.zones.length}`);
    console.log(`   Devices/Gateways: ${LAND_DISPLACEMENT_SEED.devices.length}`);
    console.log(`   Instruments     : ${LAND_DISPLACEMENT_SEED.instruments.length}`);
    console.log('===============================================================');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Land Displacement Seed Failed:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

runLandDisplacementSeed();

