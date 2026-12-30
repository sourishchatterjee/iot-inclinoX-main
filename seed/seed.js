import dotenv from 'dotenv';
import pkg from 'pg';
import { DAM_SEED } from './damSeedData.js';

dotenv.config();

const { Pool } = pkg;

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5533', 10),
  database: process.env.DB_NAME || 'techfabrswall_db',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgrespassword',
});

async function runSeed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Sync serial sequences in case previous rows were inserted with explicit IDs
    await client.query(`SELECT setval(pg_get_serial_sequence('organizations', 'id'), COALESCE((SELECT MAX(id) FROM organizations), 1), true);`);
    await client.query(`SELECT setval(pg_get_serial_sequence('projects', 'id'), COALESCE((SELECT MAX(id) FROM projects), 1), true);`);
    await client.query(`SELECT setval(pg_get_serial_sequence('alert_rules', 'id'), COALESCE((SELECT MAX(id) FROM alert_rules), 1), true);`);

    // 0. Master Asset Types (18 Disaster Management Asset Types)
    await client.query(`
      CREATE TABLE IF NOT EXISTS asset_types (
        id SERIAL PRIMARY KEY,
        type VARCHAR(255) NOT NULL UNIQUE,
        "assetCategory" VARCHAR(255) NOT NULL DEFAULT 'Disaster Management',
        "hazardType" VARCHAR(255) DEFAULT 'Structural / Slope',
        color VARCHAR(64) DEFAULT '#0284c7',
        icon VARCHAR(64) DEFAULT 'Mountain',
        description TEXT,
        "isActive" BOOLEAN DEFAULT true,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const MASTER_ASSET_TYPES = [
      { type: 'Slope', assetCategory: 'Slope & Landslide', hazardType: 'Slope Failure / Landslide', color: '#0284c7', icon: 'Mountain', description: 'Natural or engineered soil/rock slope monitored for shear movement and instability.' },
      { type: 'RS Wall', assetCategory: 'Retaining & Earth Structures', hazardType: 'Wall Tilt / Earth Pressure', color: '#475569', icon: 'Shield', description: 'Reinforced soil or retaining wall structure monitored for lateral tilt and earth pressure.' },
      { type: 'Dam & Reservoir', assetCategory: 'Hydro & Dam Infrastructure', hazardType: 'Dam Seepage / Deformation', color: '#0ea5e9', icon: 'Waves', description: 'Main dam body, abutment, and reservoir basin monitored for seepage, pore pressure, and deformation.' },
      { type: 'Spillway & Barrage', assetCategory: 'Hydro & Dam Infrastructure', hazardType: 'Hydraulic / Structural', color: '#f59e0b', icon: 'Waves', description: 'Spillway gates, chutes, and barrage piers subjected to high-velocity hydraulic loads.' },
      { type: 'Embankment & Levee', assetCategory: 'Retaining & Earth Structures', hazardType: 'Breach / Settlement', color: '#0d9488', icon: 'Mountain', description: 'Earthen flood embankment or levee monitored for settlement, piping, and breach risk.' },
      { type: 'Landslide Zone', assetCategory: 'Slope & Landslide', hazardType: 'Landslide / Creep', color: '#ea580c', icon: 'AlertTriangle', description: 'Active or historic landslide mass monitored for deep-seated creep and rapid acceleration.' },
      { type: 'Rockfall & Cliff', assetCategory: 'Slope & Landslide', hazardType: 'Rockfall / Detachment', color: '#dc2626', icon: 'Mountain', description: 'Steep rock face or cliff prone to wedge failure, toppling, and rockfall detachment.' },
      { type: 'Debris Flow Path', assetCategory: 'Slope & Landslide', hazardType: 'Debris Flow / Mudslide', color: '#d97706', icon: 'AlertTriangle', description: 'Mountain gully or drainage channel susceptible to rainfall-triggered debris flows.' },
      { type: 'Bridge & Viaduct', assetCategory: 'Transport & Bridges', hazardType: 'Pier Tilt / Scour', color: '#6366f1', icon: 'Layers', description: 'Bridge piers, abutments, and viaduct spans monitored for scour, tilt, and deck vibration.' },
      { type: 'Tunnel & Cavern', assetCategory: 'Underground & Tunnels', hazardType: 'Convergence / Collapse', color: '#7c3aed', icon: 'Box', description: 'Underground excavation, headrace tunnel, or cavern monitored for wall convergence and roof load.' },
      { type: 'Flood & River Basin', assetCategory: 'Hydro & Flood', hazardType: 'Flash Flood / River Surge', color: '#0369a1', icon: 'Waves', description: 'River gauge station and floodplain zone monitored for rapid water-level rise.' },
      { type: 'Tailings Dam & Mine', assetCategory: 'Mining & Industrial', hazardType: 'Tailings Liquefaction', color: '#b45309', icon: 'Shield', description: 'Mine tailings impoundment and open-pit bench monitored for liquefaction and slope stability.' },
      { type: 'Coastal Seawall & Dyke', assetCategory: 'Coastal & Storm Surge', hazardType: 'Cyclone / Storm Surge', color: '#0891b2', icon: 'Waves', description: 'Coastal protection seawall or dyke exposed to wave impact and storm surge overtopping.' },
      { type: 'Pipeline & Utility', assetCategory: 'Lifeline Corridors', hazardType: 'Ground Movement / Rupture', color: '#059669', icon: 'Activity', description: 'Critical water, gas, or penstock pipeline corridor crossing unstable terrain.' },
      { type: 'Critical Building', assetCategory: 'Critical Infrastructure', hazardType: 'Seismic / Structural Tilt', color: '#be123c', icon: 'Building2', description: 'Powerhouse, control room, hospital, or high-rise building monitored for structural drift.' },
      { type: 'Railway & Highway Cut', assetCategory: 'Transport & Bridges', hazardType: 'Cut Slope Failure', color: '#9333ea', icon: 'Layers', description: 'Excavated highway or railway cut-slope corridor monitored for rockslide and shoulder slip.' },
      { type: 'Power Substation & Tower', assetCategory: 'Energy & Grid', hazardType: 'Foundation / Wind Tilt', color: '#ca8a04', icon: 'Zap', description: 'High-voltage transmission tower or switchyard foundation on hillside terrain.' },
      { type: 'Seismic Fault Zone', assetCategory: 'Geohazard & Seismic', hazardType: 'Earthquake / Fault Slip', color: '#991b1b', icon: 'Activity', description: 'Active tectonic fault zone monitored for micro-seismic activity and coseismic displacement.' },
    ];

    for (const at of MASTER_ASSET_TYPES) {
      await client.query(
        `INSERT INTO asset_types (type, "assetCategory", "hazardType", color, icon, description, "isActive", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, true, NOW(), NOW())
         ON CONFLICT (type) DO UPDATE SET
           "assetCategory" = EXCLUDED."assetCategory",
           "hazardType" = EXCLUDED."hazardType",
           color = EXCLUDED.color,
           icon = EXCLUDED.icon,
           description = EXCLUDED.description,
           "updatedAt" = NOW()`,
        [at.type, at.assetCategory, at.hazardType, at.color, at.icon, at.description]
      );
    }

    // 0b. Master Sensor Types (16 Disaster Management Sensor Types)
    await client.query(`
      CREATE TABLE IF NOT EXISTS sensor_types (
        id SERIAL PRIMARY KEY,
        type VARCHAR(255) NOT NULL UNIQUE,
        "parameterName" VARCHAR(255) NOT NULL DEFAULT 'value',
        unit VARCHAR(64) NOT NULL DEFAULT 'unit',
        "rawUnit" VARCHAR(64) DEFAULT 'unit',
        "defaultWarning" DOUBLE PRECISION DEFAULT 10,
        "defaultCritical" DOUBLE PRECISION DEFAULT 20,
        color VARCHAR(64) DEFAULT '#0284c7',
        description TEXT,
        "isActive" BOOLEAN DEFAULT true,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const MASTER_SENSOR_TYPES = [
      { type: 'Tilt Meter', parameterName: 'angularDisplacement', unit: 'deg', rawUnit: 'deg', defaultWarning: 1.5, defaultCritical: 3.0, color: '#0284c7', description: 'Biaxial/triaxial MEMS or electrolytic tiltmeter for angular displacement.' },
      { type: 'Inclinometer', parameterName: 'lateralDisplacement', unit: 'mm', rawUnit: 'mm', defaultWarning: 15.0, defaultCritical: 30.0, color: '#2563eb', description: 'In-place borehole inclinometer measuring lateral ground movement with depth.' },
      { type: 'Piezometer', parameterName: 'porePressure', unit: 'kPa', rawUnit: 'Hz', defaultWarning: 350.0, defaultCritical: 480.0, color: '#0ea5e9', description: 'Vibrating-wire piezometer measuring pore water pressure and seepage uplift.' },
      { type: 'Rain Gauge', parameterName: 'rainfall', unit: 'mm', rawUnit: 'mm', defaultWarning: 50.0, defaultCritical: 100.0, color: '#0d9488', description: 'Tipping-bucket rain gauge measuring cumulative and hourly rainfall intensity.' },
      { type: 'Water Level Sensor', parameterName: 'waterLevel', unit: 'm', rawUnit: 'm', defaultWarning: 825.0, defaultCritical: 830.0, color: '#0369a1', description: 'Reservoir or borehole water level transducer.' },
      { type: 'River Level Sensor', parameterName: 'riverWaterLevel', unit: 'm', rawUnit: 'm', defaultWarning: 650.0, defaultCritical: 655.0, color: '#0891b2', description: 'Radar/ultrasonic river stage sensor for downstream flood monitoring.' },
      { type: 'Accelerometer', parameterName: 'acceleration', unit: 'm/s2', rawUnit: 'g', defaultWarning: 0.5, defaultCritical: 1.5, color: '#7c3aed', description: 'Triaxial strong-motion accelerometer for structural vibration and seismic response.' },
      { type: 'Seismometer', parameterName: 'groundVelocity', unit: 'mm/s', rawUnit: 'mm/s', defaultWarning: 5.0, defaultCritical: 15.0, color: '#9333ea', description: 'Broadband seismometer measuring ground particle velocity.' },
      { type: 'GPS / GNSS', parameterName: 'coordinates', unit: 'mm', rawUnit: 'deg', defaultWarning: 15.0, defaultCritical: 30.0, color: '#6366f1', description: 'RTK GNSS rover for millimeter-level 3D surface displacement.' },
      { type: 'Weather Station', parameterName: 'temperature', unit: 'C', rawUnit: 'C', defaultWarning: 42.0, defaultCritical: 48.0, color: '#f59e0b', description: 'Automated hydro-meteorological station (temperature, humidity, pressure).' },
      { type: 'Wind Sensor', parameterName: 'windSpeed', unit: 'm/s', rawUnit: 'm/s', defaultWarning: 18.0, defaultCritical: 28.0, color: '#10b981', description: 'Ultrasonic anemometer for wind speed and direction.' },
      { type: 'Strain Gauge', parameterName: 'microstrain', unit: 'ue', rawUnit: 'mV/V', defaultWarning: 300.0, defaultCritical: 600.0, color: '#ea580c', description: 'Vibrating-wire or foil strain gauge on concrete/steel structural members.' },
      { type: 'Crack Meter', parameterName: 'crackWidth', unit: 'mm', rawUnit: 'Hz', defaultWarning: 5.0, defaultCritical: 12.0, color: '#dc2626', description: 'Joint/crack displacement transducer across structural joints or rock fissures.' },
      { type: 'Soil Moisture Sensor', parameterName: 'soilMoisture', unit: '%', rawUnit: '%', defaultWarning: 45.0, defaultCritical: 65.0, color: '#059669', description: 'Volumetric soil moisture sensor for slope saturation and landslide early warning.' },
      { type: 'Gas Detector', parameterName: 'gasConcentration', unit: 'ppm', rawUnit: 'ppm', defaultWarning: 25.0, defaultCritical: 50.0, color: '#b45309', description: 'Subsurface/tunnel gas concentration monitor (CH4/H2S/CO).' },
      { type: 'Structural Load Sensor', parameterName: 'structuralLoad', unit: 'kN', rawUnit: 'mV/V', defaultWarning: 800.0, defaultCritical: 1100.0, color: '#475569', description: 'Anchor/tieback load cell monitoring retaining wall and dam post-tensioned tendons.' },
    ];

    for (const st of MASTER_SENSOR_TYPES) {
      await client.query(
        `INSERT INTO sensor_types (type, "parameterName", unit, "rawUnit", "defaultWarning", "defaultCritical", color, description, "isActive", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, NOW(), NOW())
         ON CONFLICT (type) DO UPDATE SET
           "parameterName" = EXCLUDED."parameterName",
           unit = EXCLUDED.unit,
           "rawUnit" = EXCLUDED."rawUnit",
           "defaultWarning" = EXCLUDED."defaultWarning",
           "defaultCritical" = EXCLUDED."defaultCritical",
           color = EXCLUDED.color,
           description = EXCLUDED.description,
           "updatedAt" = NOW()`,
        [st.type, st.parameterName, st.unit, st.rawUnit, st.defaultWarning, st.defaultCritical, st.color, st.description]
      );
    }

    // 0c. Master Instrument Types
    await client.query(`
      CREATE TABLE IF NOT EXISTS instrument_types (
        id SERIAL PRIMARY KEY,
        type VARCHAR(255) NOT NULL UNIQUE,
        label VARCHAR(255) NOT NULL,
        icon VARCHAR(64) DEFAULT 'gauge',
        color VARCHAR(64) DEFAULT '#0ea5e9',
        "rawUnit" VARCHAR(64) DEFAULT 'Hz',
        "engUnit" VARCHAR(64) DEFAULT 'unit',
        "compatibleInterfaces" JSONB DEFAULT '[]'::jsonb,
        description TEXT,
        "isActive" BOOLEAN DEFAULT true,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    // 1. Organization
    const org = DAM_SEED.organization;
    let orgRes = await client.query('SELECT id FROM organizations WHERE code = $1 LIMIT 1', [org.code]);
    let organizationId;
    if (orgRes.rows.length > 0) {
      organizationId = orgRes.rows[0].id;
      await client.query(
        `UPDATE organizations SET name = $1, description = $2, address = $3, "contactEmail" = $4, type = $5, status = $6, "updatedAt" = NOW() WHERE id = $7`,
        [org.name, org.description, org.address, org.contactEmail, org.type, org.status, organizationId]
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
    const proj = DAM_SEED.project;
    let projRes = await client.query('SELECT id FROM projects WHERE code = $1 LIMIT 1', [proj.code]);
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

    // 3. Sites (SERIAL integer PK id, string code in siteId)
    await client.query(`ALTER TABLE sites ADD COLUMN IF NOT EXISTS "siteId" VARCHAR(255);`);
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "sites_siteId_uq" ON sites ("siteId");`);
    for (const s of DAM_SEED.sites) {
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

    // 4. Monitored Zones (rename legacy structures table if present, then upsert with polygon boundaries)
    await client.query(`
      DO $$
      BEGIN
        IF to_regclass('public.structures') IS NOT NULL AND to_regclass('public.monitored_zones') IS NULL THEN
          ALTER TABLE structures RENAME TO monitored_zones;
        END IF;
      END$$;
    `);
    await client.query(`ALTER TABLE monitored_zones ADD COLUMN IF NOT EXISTS "assetCategory" VARCHAR(255) DEFAULT 'Disaster Management';`);
    await client.query(`ALTER TABLE monitored_zones ADD COLUMN IF NOT EXISTS "hazardType" VARCHAR(255) DEFAULT 'Structural / Slope';`);
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "monitored_zones_code_uq" ON monitored_zones (code);`);
    for (const st of DAM_SEED.structures) {
      if (st.code && st.id && st.code !== st.id) {
        await client.query(`UPDATE monitored_zones SET code = $1 WHERE code = $2`, [st.id, st.code]);
      }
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
          st.siteId,
          st.name,
          st.id,
          st.type,
          st.assetCategory || 'Disaster Management',
          st.hazardType || 'Structural / Slope',
          st.latitude,
          st.longitude,
          st.heightElevation,
          st.description,
          JSON.stringify(st.polygon),
          st.polygonColor,
        ]
      );
    }

    // 5. Devices + 24h Telemetry Records + Raw Telemetry Data
    await client.query(`ALTER TABLE devices ADD COLUMN IF NOT EXISTS "deviceCode" VARCHAR(255);`);
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "devices_deviceCode_uq" ON devices ("deviceCode");`);
    const now = Date.now();
    let telemetryInserted = 0;
    let rawInserted = 0;

    for (const d of DAM_SEED.devices) {
      const resTilt = Number(Math.hypot(d.baseTiltX, d.baseTiltY).toFixed(4));
      const xDisp = Number((1000 * Math.sin((d.baseTiltX * Math.PI) / 180)).toFixed(3));
      const yDisp = Number((1000 * Math.sin((d.baseTiltY * Math.PI) / 180)).toFixed(3));
      const totDisp = Number(Math.hypot(xDisp, yDisp).toFixed(3));

      await client.query(
        `INSERT INTO devices (
           "deviceCode", "organizationId", "projectId", "siteId", "structureId", name, "serialNumber", status,
           battery, "signalStrength", temperature, "xTilt", "yTilt", "resultantTilt",
           "xDisplacement", "yDisplacement", "totalDisplacement", latitude, longitude, elevation,
           category, "deviceModel", "communicationType", "lastSeen", "createdAt", "updatedAt"
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8,
           $9, $10, $11, $12, $13, $14,
           $15, $16, $17, $18, $19, $20,
           $21, $22, $23, NOW(), NOW(), NOW()
         )
         ON CONFLICT ("deviceCode") DO UPDATE SET
           "organizationId" = EXCLUDED."organizationId",
           "projectId" = EXCLUDED."projectId",
           "siteId" = EXCLUDED."siteId",
           "structureId" = EXCLUDED."structureId",
           name = EXCLUDED.name,
           "serialNumber" = EXCLUDED."serialNumber",
           status = EXCLUDED.status,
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
          d.id, organizationId, projectId, d.siteId, d.structureId, d.name, d.serialNumber, d.status,
          d.battery, d.signalStrength, d.baseTemp, d.baseTiltX, d.baseTiltY, resTilt,
          xDisp, yDisp, totDisp, d.latitude, d.longitude, d.elevation,
          d.category, d.deviceModel, d.communicationType,
        ]
      );

      const existingCountRes = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM telemetry_records WHERE "deviceId" = $1',
        [d.id]
      );
      if ((existingCountRes.rows[0]?.cnt || 0) < 24) {
        for (let h = 23; h >= 0; h--) {
          const ts = new Date(now - h * 3600 * 1000);
          const wave = Math.sin((24 - h) * 0.45) * 0.015;
          const xt = Number((d.baseTiltX + wave).toFixed(4));
          const yt = Number((d.baseTiltY - wave * 0.7).toFixed(4));
          const rt = Number(Math.hypot(xt, yt).toFixed(4));
          const xd = Number((1000 * Math.sin((xt * Math.PI) / 180)).toFixed(3));
          const yd = Number((1000 * Math.sin((yt * Math.PI) / 180)).toFixed(3));
          const td = Number(Math.hypot(xd, yd).toFixed(3));
          const temp = Number((d.baseTemp + Math.sin((24 - h) * 0.26) * 2.1).toFixed(2));
          const rawPayload = {
            deviceId: d.id,
            timestamp: ts.toISOString(),
            xTilt: xt,
            yTilt: yt,
            resultantTilt: rt,
            xDisplacement: xd,
            yDisplacement: yd,
            totalDisplacement: td,
            temperature: temp,
            units: { tilt: 'deg', displacement: 'mm', temperature: 'C' },
            source: 'tehri-dam-seed',
          };

          await client.query(
            `INSERT INTO telemetry_records (
               "deviceId", "schemaVersion", timestamp, "xTilt", "yTilt", "zTilt", yaw, "resultantTilt",
               "xDisplacement", "yDisplacement", "zDisplacement", "totalDisplacement", temperature,
               "batteryVoltage", csq, "motionClassification", "alarmActive", units, "rawPayload"
             ) VALUES (
               $1, 2, $2, $3, $4, 0, 0, $5,
               $6, $7, 0, $8, $9,
               12.4, -65, 'STABLE', false, $10::jsonb, $11::jsonb
             )`,
            [
              d.id, ts, xt, yt, rt, xd, yd, td, temp,
              JSON.stringify({ tilt: 'deg', displacement: 'mm', temperature: 'C' }),
              JSON.stringify(rawPayload),
            ]
          );
          telemetryInserted++;

          await client.query(
            `INSERT INTO raw_telemetry_data (
               "deviceId", "ingestProtocol", "sensorCategory", "qualityScore", severity, "rawPayload", "normalizedMeta", "receivedAt", timestamp
             ) VALUES ($1, 'HTTP', 'Tilt Meter', 100, 'Normal', $2::jsonb, $3::jsonb, $4, $4)
             ON CONFLICT ("deviceId", timestamp) DO NOTHING`,
            [
              d.id,
              JSON.stringify(rawPayload),
              JSON.stringify({
                parameterName: 'angularDisplacement',
                unit: 'deg',
                severity: 'Normal',
                qualityScore: 100,
              }),
              ts,
            ]
          );
          rawInserted++;
        }
      }
    }

    // 6. All 16 Instrument Types, Datalogger Channels, Calibrations, Installations, Sensor Readings & Raw Data
    await client.query(`ALTER TABLE instruments ADD COLUMN IF NOT EXISTS "instrumentCode" VARCHAR(64);`);
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "instruments_instrumentCode_uq" ON instruments ("instrumentCode");`);
    let sensorRowsInserted = 0;
    for (const inst of DAM_SEED.instruments) {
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
           "lastUnit" = EXCLUDED."lastUnit",
           "lastRawUnit" = EXCLUDED."lastRawUnit",
           "lastReadingAt" = NOW(),
           "updatedAt" = NOW()`,
        [
          inst.id, organizationId, projectId, inst.siteId, inst.instrumentType, inst.serialNumber,
          inst.manufacturer, inst.associatedDeviceId, inst.latitude, inst.longitude,
          JSON.stringify(inst.thresholds), inst.baseValue, inst.unit, inst.rawUnit,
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

      await client.query(
        `UPDATE instrument_calibrations
         SET "rawUnit" = $2, "engineeringUnit" = $3, "updatedAt" = NOW()
         WHERE "instrumentId" = $1`,
        [inst.id, inst.rawUnit, inst.unit]
      );
      const calExists = await client.query('SELECT 1 FROM instrument_calibrations WHERE "instrumentId" = $1 LIMIT 1', [inst.id]);
      if (calExists.rows.length === 0) {
        await client.query(
          `INSERT INTO instrument_calibrations ("instrumentId", "rawUnit", "engineeringUnit", method, "zeroReading", "tempCorrection", "calibrationDate", "calibratedBy", "createdAt", "updatedAt")
           VALUES ($1, $2, $3, 'Manufacturer formula', '0.0', 'Linear Temp Compensation', '2026-01-15', 'THDC Geotechnical Lab', NOW(), NOW())`,
          [inst.id, inst.rawUnit, inst.unit]
        );
      }

      const installExists = await client.query('SELECT 1 FROM instrument_installations WHERE "instrumentId" = $1 LIMIT 1', [inst.id]);
      if (installExists.rows.length === 0) {
        await client.query(
          `INSERT INTO instrument_installations ("instrumentId", "siteZone", chainage, "depthM", latitude, longitude, "elevationM", "installationDate", "photoUrls", "createdAt", "updatedAt")
           VALUES ($1, $2, 'CH 0+240', '25.0', $3, $4, '815.0', '2026-01-20', '[]'::jsonb, NOW(), NOW())`,
          [inst.id, inst.siteId, inst.latitude, inst.longitude]
        );
      }

      // Refresh existing seed sensor readings with canonical parameterName + units + insert 24h series
      for (let h = 23; h >= 0; h--) {
        const ts = new Date(now - h * 3600 * 1000);
        const val = Number((inst.baseValue * (1 + Math.sin((24 - h) * 0.35) * 0.02)).toFixed(4));
        const sensorPayload = {
          instrumentId: inst.id,
          instrumentType: inst.instrumentType,
          parameterName: inst.parameterName,
          [inst.parameterName]: val,
          value: val,
          unit: inst.unit,
          rawUnit: inst.rawUnit,
          source: 'tehri-dam-seed',
        };
        const res = await client.query(
          `INSERT INTO sensor_readings (
             "deviceId", "instrumentId", "channelCode", "sensorType", value, "rawValue",
             unit, "rawUnit", temperature, "batteryVoltage", csq, "alarmActive", "rawPayload", timestamp
           ) VALUES (
             $1, $2, $3, $4, $5, $5,
             $6, $7, 21.5, 12.4, -64, false, $8::jsonb, $9
           )
           ON CONFLICT ("deviceId", "instrumentId", "timestamp") DO UPDATE SET
             "channelCode" = EXCLUDED."channelCode",
             "sensorType" = EXCLUDED."sensorType",
             value = EXCLUDED.value,
             "rawValue" = EXCLUDED."rawValue",
             unit = EXCLUDED.unit,
             "rawUnit" = EXCLUDED."rawUnit",
             "rawPayload" = EXCLUDED."rawPayload"`,
          [
            inst.associatedDeviceId,
            inst.id,
            inst.channelCode,
            inst.instrumentType,
            val,
            inst.unit,
            inst.rawUnit,
            JSON.stringify(sensorPayload),
            ts,
          ]
        );
        if (res.rowCount > 0) sensorRowsInserted++;
      }

      // Also ensure at least one normalized/raw entry exists in raw_telemetry_data for this instrument
      const rawInstCount = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM raw_telemetry_data WHERE "deviceId" = $1 AND "sensorCategory" = $2`,
        [inst.id, inst.instrumentType]
      );
      if ((rawInstCount.rows[0]?.cnt || 0) === 0) {
        await client.query(
          `INSERT INTO raw_telemetry_data (
             "deviceId", "ingestProtocol", "sensorCategory", "qualityScore", severity, "rawPayload", "normalizedMeta", "receivedAt", timestamp
           ) VALUES ($1, 'MQTT', $2, 100, 'Normal', $3::jsonb, $4::jsonb, NOW(), NOW())
           ON CONFLICT ("deviceId", timestamp) DO NOTHING`,
          [
            inst.id,
            inst.instrumentType,
            JSON.stringify({
              instrumentId: inst.id,
              deviceId: inst.associatedDeviceId,
              parameterName: inst.parameterName,
              [inst.parameterName]: inst.baseValue,
              unit: inst.unit,
              rawUnit: inst.rawUnit,
            }),
            JSON.stringify({
              parameterName: inst.parameterName,
              unit: inst.unit,
              rawUnit: inst.rawUnit,
              severity: 'Normal',
              qualityScore: 100,
            }),
          ]
        );
        rawInserted++;
      }
    }

    // 7. Alert Rules for Tehri Dam
    const rules = [
      {
        ruleName: 'Tehri Dam Crest Tilt Threshold',
        siteName: 'Main Rockfill Embankment & Crest',
        deviceIds: ['TEHRI-TM-01', 'TEHRI-TM-02', 'TEHRI-INC-01', 'TEHRI-INC-02'],
        parameter: 'tilt',
        thresholdValue: 1.5,
        critical: 2.0,
        warning: 1.5,
        info: 0.8,
        severity: 'CRITICAL',
        message: 'Tehri Dam structural tilt exceeded safe threshold.',
      },
      {
        ruleName: 'Tehri Dam Total Displacement Alert',
        siteName: 'Main Rockfill Embankment & Crest',
        deviceIds: ['TEHRI-INC-01', 'TEHRI-INC-02', 'TEHRI-GNSS-01'],
        parameter: 'displacement',
        thresholdValue: 15.0,
        critical: 25.0,
        warning: 15.0,
        info: 8.0,
        severity: 'WARNING',
        message: 'Tehri Dam lateral/crest displacement exceeded warning threshold.',
      },
    ];

    for (const r of rules) {
      const exists = await client.query('SELECT 1 FROM alert_rules WHERE "ruleName" = $1 LIMIT 1', [r.ruleName]);
      if (exists.rows.length === 0) {
        await client.query(
          `INSERT INTO alert_rules (
             "ruleName", "projectId", "projectName", "siteId", "siteName", "deviceIds", emails,
             parameter, condition, operator, "thresholdValue", critical_threshold, warning_threshold,
             info_threshold, severity, message, enabled, "organizationId", "createdAt", "updatedAt"
           ) VALUES (
             $1, $2, $3, $4, $5, $6::json, '["damsafety@thdc-india.example.in"]'::json,
             $7, 'GREATER_THAN', '>', $8, $9, $10, $11, $12, $13, true, $14, NOW(), NOW()
           )`,
          [
            r.ruleName, String(projectId), proj.name, null, r.siteName, JSON.stringify(r.deviceIds),
            r.parameter, r.thresholdValue, r.critical, r.warning, r.info, r.severity, r.message, organizationId,
          ]
        );
      }
    }

    await client.query('COMMIT');
    console.log('===============================================================');
    console.log('✅ Indian Dam Seed Completed: Tehri Dam (Uttarakhand, India)');
    console.log(`   Organization ID : ${organizationId} (${org.name})`);
    console.log(`   Project ID      : ${projectId} (${proj.name})`);
    console.log(`   Sites           : ${DAM_SEED.sites.length}`);
    console.log(`   Structures      : ${DAM_SEED.structures.length} (with polygon coordinates)`);
    console.log(`   Devices         : ${DAM_SEED.devices.length} (+${telemetryInserted} telemetry records)`);
    console.log(`   Instruments     : ${DAM_SEED.instruments.length} all 16 types (${sensorRowsInserted} sensor readings)`);
    console.log(`   Raw Time-Series : +${rawInserted} raw_telemetry_data rows`);
    console.log('===============================================================');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Dam seed failed:', err.stack || err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

runSeed();
