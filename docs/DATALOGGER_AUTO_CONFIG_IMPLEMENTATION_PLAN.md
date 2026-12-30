# Datalogger Auto-Configuration & Dynamic `schemaVersion: 2` Telemetry — Implementation Plan

> **Scope:** End-to-end architectural and implementation plan for configuring a datalogger + its channels/sensors/calibrations in the platform, automatically provisioning the deployed hardware (or dynamic simulator), and streaming telemetry in the canonical `schemaVersion: 2` `sensors[]` packet format.
>
> **Status:** Planning document only (no code changes made).

---

## 1. Current State in This Repository (What Already Exists)

Before adding anything new, note that **half of the pipeline is already built**:

1. **Configuration Tables & Backend APIs**
   - `devices` (`backend/src/models/Device.js`): stores `sleep_count`, `wake_count`, `communicationType`, `networkIdentity`, `monitoringSettings`, `calibrate`, `deviceModel`.
   - `datalogger_channels` (`backend/src/models/DataloggerChannel.js`): maps `dataloggerDeviceId` + `channelCode` (`CH 1`, `CH 2`, ...) -> `interfaceType` + `instrumentId`.
   - `instruments` (`backend/src/models/Instrument.js`): stores `instrumentType`, `thresholds` (`warning`, `critical`, `unit`), `associatedDeviceId`, `status`.
   - `instrument_calibrations` (`backend/src/models/InstrumentCalibration.js`): stores `rawUnit`, `engineeringUnit`, `method`, `zeroReading`, `coefficients`, `tempCorrection`.
   - `backend/src/modules/instrumentation/instrumentation.routes.js`: exposes `GET/PUT /api/dataloggers/:deviceId/channels`, `PUT /api/instruments/:id/calibration`, `PUT /api/instruments/:id/thresholds`, `POST /api/instruments/:id/commissioning`.

2. **Valkey Metadata Sync (`backend/src/services/valkeyService.js`)**
   - Syncs `meta:device:<deviceId>`, `meta:sensor:<instrumentId>`, `meta:gateway:<deviceId>`, and `meta:gateway:channels:<deviceId>` into Valkey.

3. **Ingestion & Storage Already Support `schemaVersion: 2` + `sensors[]`**
   - `service_data_normalization/internal/receivers/http.go` accepts `POST /api/telemetry/ingest/:deviceId` (port `8090`, plus MQTT `1883`, TCP `7001`, UDP `7002`) and runs the Go normalization pipeline (`pipeline.go`) before publishing to NATS (`stor_data`).
   - `service_stor_data/src/index.js` (`extractNestedSensors`) already parses `payload.sensors[]`, upserts each entry into `sensor_readings`, updates `instruments` latest snapshots, and inserts the device envelope into `telemetry_records`.
   - `simulator/digitalTwin4Simulator.js` emits this exact `schemaVersion: 2` JSON packet structure (currently with hardcoded device/sensor arrays).

---

## 2. Gaps to Solve for True "Configure -> Deploy -> Auto-Configure -> Stream"

1. **No versioned Device Provisioning Manifest:** Configuration lives across 4 tables (`devices`, `datalogger_channels`, `instruments`, `instrument_calibrations`) with no unified snapshot, `configVersion`, or `configHash`.
2. **No hardware/device-authenticated config pull/push endpoints:** Existing routes require a **user JWT** (`authenticate(fastify)`), which field dataloggers do not have.
3. **No sync/acknowledgment tracking:** The platform cannot tell whether deployed hardware has received and applied the latest channel/sensor/calibration config (`PENDING` vs `APPLIED` vs `FAILED`).
4. **No bidirectional config-change signal on ingestion ACK:** When a field device posts telemetry, the `202` ACK does not tell the device whether its config version is stale.
5. **Simulator/firmware is static:** `simulator/digitalTwin4Simulator.js` uses hardcoded arrays instead of fetching the live manifest for `deviceId` and emitting packets dynamically based on assigned channels.

---

## 3. Target End-to-End Flow

```text
[1. Admin configures in UI]
   Device + Channels (CH 1..N) + Instruments + Calibrations + Thresholds
        │
        ▼
[2. Backend builds & versions Manifest]
   Generates configVersion (v1, v2...) + SHA-256 configHash
   Stores in DB + Valkey (`cfg:device:<deviceId>`)
   Sets device configSyncStatus = 'PENDING'
        │
        ├──────────────────────────────────────────────────────┐
        ▼ (Pull on Boot / Deploy / Heartbeat)                  ▼ (Optional Push via MQTT)
[3a. GET /api/provision/devices/:deviceId/config]      [3b. MQTT topic: devices/<id>/config]
   Authenticated by Device Token / DevEUI / mTLS
   Returns exact channels[], instruments[], timing, calibration
        │
        ▼
[4. Deployed Datalogger Auto-Configures Hardware Interfaces]
   - Configures sampling/upload cadence (sleep_count, wake_count)
   - Enables only mapped channels (CH 1..CH 3) & interfaces (VW, Wheatstone, 4-20mA, RS485)
   - Loads calibration formula/zeroReading & thresholds locally
   - Sends POST /api/provision/devices/:deviceId/config/ack { configVersion, status: 'APPLIED' }
        │
        ▼
[5. Deployed Datalogger Streams Live Packets]
   POST http://<host>:8090/api/telemetry/ingest/:deviceId  (or MQTT / TCP)
   Body: exact schemaVersion: 2 JSON with dynamic `sensors[]`
   - Response ACK includes `{ latestConfigVersion, configUpdateRequired }`
   - If `configUpdateRequired === true`, device re-fetches step [3a] automatically
```

---

## 4. Detailed Implementation Plan by Layer

### Phase 1 — Database & Versioning (`backend`)

1. **Add configuration sync fields to `devices` (`backend/src/models/Device.js` & `backend/src/db/schema.js`)**
   - `deviceSecretHash` (`VARCHAR(255)`, nullable): hashed provisioning key for hardware authentication (or `provisioningToken` preview once on generation).
   - `desiredConfigVersion` (`INTEGER`, default `1`): increments automatically whenever device settings, channel mappings, instrument thresholds, or calibrations change.
   - `desiredConfigHash` (`VARCHAR(64)`): SHA-256 of the canonical manifest JSON (prevents redundant re-syncs when nothing changed).
   - `appliedConfigVersion` (`INTEGER`, default `0`): last version confirmed by the deployed hardware.
   - `configSyncStatus` (`VARCHAR(32)`, default `'UNPROVISIONED'`): `UNPROVISIONED` | `PENDING` | `SYNCED` | `FAILED`.
   - `lastConfigSyncAt` (`TIMESTAMPTZ`, nullable) & `lastConfigError` (`TEXT`, nullable).

2. **Optional Config Audit History table (`device_config_snapshots`)**
   - Columns: `id`, `deviceId`, `version`, `configHash`, `manifest` (`JSONB`), `createdBy`, `createdAt`, `appliedAt`.
   - Allows rollback and auditability when engineers re-map channels or change calibration coefficients in the field.

---

### Phase 2 — Canonical Device Manifest Builder (`backend/src/services/deviceConfigService.js`)

Create a service that compiles a deterministic manifest for a given `deviceId` from PostgreSQL:

1. Fetch `Device`, `DataloggerChannel` (ordered by `channelCode` where `instrumentId IS NOT NULL`), linked `Instrument`s, and each instrument's `InstrumentCalibration`.
2. Build canonical JSON manifest:
   ```json
   {
     "deviceId": "ABCDEF0004",
     "configVersion": 3,
     "configHash": "a94f...e12c",
     "generatedAt": "2026-12-17T08:30:00.000Z",
     "telemetry": {
       "schemaVersion": 2,
       "ingestEndpoint": "/api/telemetry/ingest/ABCDEF0004",
       "sampleIntervalSec": 30,
       "uploadIntervalMin": 15,
       "wakeDurationSec": 30,
       "protocol": "HTTP"
     },
     "channels": [
       {
         "channelCode": "CH 1",
         "interfaceType": "Vibrating wire",
         "instrumentId": "INST-CRACK-01",
         "sensorType": "Crackmeter",
         "calibration": {
           "rawUnit": "Hz",
           "engineeringUnit": "mm",
           "method": "Manufacturer formula",
           "zeroReading": "2450.0",
           "coefficients": { "a": 0.0125, "b": 0, "c": 0 },
           "tempCorrection": "Disabled"
         },
         "thresholds": { "warning": 10, "critical": 20, "unit": "mm" }
       }
     ]
   }
   ```
3. **Trigger manifest rebuild + Valkey publish (`cfg:device:<deviceId>`)** whenever any of these endpoints succeed:
   - `PUT /api/devices/:id`
   - `PUT /api/dataloggers/:deviceId/channels`
   - `PUT /api/instruments/:id/calibration`
   - `PUT /api/instruments/:id/thresholds`
   - `POST /api/devices/:id/set-reference` / `reset-reference`
4. Increment `desiredConfigVersion`, set `configSyncStatus = 'PENDING'`, store in Valkey (`cfg:device:<deviceId>`), and optionally publish an MQTT retained/command message if an MQTT broker is enabled.

---

### Phase 3 — Device Authentication & Provisioning APIs (`backend/src/modules/devices/deviceProvisioning.routes.js`)

Add dedicated **machine-to-machine (device)** routes separate from user JWT routes:

1. **Middleware `authenticateDevice()`**
   - Reads `X-Device-Key` (or `Authorization: Bearer <deviceKey>`) + validates against `device.deviceSecretHash` (and optionally checks `networkIdentity` / DevEUI / MAC).
   - Admin endpoint to generate/rotate keys: `POST /api/devices/:id/provisioning-key` (user JWT, `SUPER_ADMIN`/`ORG_ADMIN`/`TECHNICIAN`).

2. **Config Pull Endpoint (`GET /api/provision/devices/:deviceId/config`)**
   - Supports `If-None-Match` (`ETag: "<configHash>"`) or `?currentVersion=2` query param -> returns `304 Not Modified` if hardware already has the latest config (saves cellular/LoRa bandwidth).
   - Otherwise returns `200 OK` with the full manifest JSON above.

3. **Config Ack Endpoint (`POST /api/provision/devices/:deviceId/config/ack`)**
   - Payload: `{ "configVersion": 3, "configHash": "...", "status": "APPLIED" | "FAILED", "error": null, "appliedChannels": ["CH 1", "CH 2", "CH 3"] }`.
   - Updates `appliedConfigVersion`, `configSyncStatus = 'SYNCED'` (or `'FAILED'`), `lastConfigSyncAt`.

4. **Deployment Activation / Lifecycle Hook**
   - When a device moves to `ACTIVE` / deployed in `DeviceAllocationPage` or `TestingCommissioningPage`, the backend marks `configSyncStatus = 'PENDING'` and readies the manifest for the first boot pull.

---

### Phase 4 — DataNormalization & Ingest Feedback (`service_data_normalization`)

1. **Read `cfg:device:<deviceId>` from Valkey in `service_data_normalization/internal/cache/valkey.go`**
   - Return `latestConfigVersion` in the `POST /api/telemetry/ingest/:deviceId` `202 Accepted` response:
     ```json
     {
       "statusCode": 202,
       "status": "normalized_and_published",
       "configVersion": 3
     }
     ```
   - This lets deployed firmware compare its local `configVersion` against the server's `configVersion` on every telemetry upload — if they differ, the hardware immediately calls `GET /api/provision/devices/:deviceId/config` to re-configure itself without waiting for a reboot.

2. **Server-side channel enrichment & calibration fallback (`service_data_normalization` + `service_stor_data`)**
   - If a packet arrives with `sensors[]` containing only `{ channelCode, rawValue }` (e.g., constrained LoRaWAN node), look up `meta:gateway:channels:<deviceId>` and `meta:sensor:<instrumentId>` in Valkey to fill `instrumentId`, `sensorType`, `interfaceType`, `unit`, and compute engineering `value` + `status` (`NORMAL` / `WARNING` / `ALARM`) before publishing to `stor_data`.
   - If a packet arrives already fully populated like your target `schemaVersion: 2` JSON (`instrumentId`, `channelCode`, `sensorType`, `interfaceType`, `rawValue`, `rawUnit`, `value`, `unit`, `temperature`, `status`, `alarmActive`), preserve all fields directly (as `service_stor_data/src/index.js` already does) and validate against the active manifest.

---

### Phase 5 — Edge Firmware / Dynamic Simulator Contract

On boot (or when `configVersion` changes), the deployed datalogger (and an updated `simulator/` mode) executes this lifecycle:

1. **Bootstrap:** Call `GET /api/provision/devices/<deviceId>/config` using its `X-Device-Key`.
2. **Apply Hardware Config:**
   - Configure ADC / Vibrating Wire / Wheatstone / RS485 drivers strictly for the channels listed in `manifest.channels[]`.
   - Apply sampling/sleep intervals (`sampleIntervalSec`, `uploadIntervalMin`) and store each channel's calibration & thresholds in non-volatile memory (NVS/Flash).
3. **Acknowledge:** Call `POST /api/provision/devices/<deviceId>/config/ack` with `status: "APPLIED"`.
4. **Measure & Emit Exact `schemaVersion: 2` Packet:**
   - Read onboard IMU/temp/power/modem (`tilt`, `displacement`, `environment.temperature`, `power.batteryVoltage`, `network.csq`).
   - Loop over configured `manifest.channels[]` -> read raw sensor value -> convert using calibration -> evaluate `thresholds` -> compute `status` & `alarmActive`.
   - Roll up device-level `alarmActive` (`any(sensor.alarmActive) || tiltAlarm`) and `motionClassification`.
   - `POST` the exact `schemaVersion: 2` payload to `/api/telemetry/ingest/:deviceId`.

---

## 5. Frontend UI Additions (`frontend`)

1. **Device Configuration / Detail Pages (`DeviceConfigurationPage.jsx`, `DeviceDetailPage.jsx`, `ChannelMappingPage.jsx`)**
   - Show a **Provisioning & Sync Badge** (`UNPROVISIONED`, `PENDING SYNC (v3)`, `SYNCED (v3)` + last sync timestamp).
   - Add a **"Generate / Copy Provisioning Key"** modal (displayed once on creation/rotation) and **"Preview Hardware Manifest JSON"** button so engineers can inspect or flash the exact config to a device offline if needed.
2. **Auto-bump feedback**
   - After saving in **Channel Mapping**, **Calibration & Units**, or **Thresholds**, display: `"Saved — Config v3 queued for device ABCDEF0004"`.

---

## 6. Verification Checklist (When Implementing)

1. **Manifest generation:** Create `ABCDEF0004`, map `CH 1` (`INST-CRACK-01`), `CH 2` (`INST02`), `CH 3` (`PZ-001`), save calibrations -> verify `GET /api/provision/devices/ABCDEF0004/config` returns `configVersion: 1` with those exact 3 channels.
2. **Auto-configuration & ACK:** Boot dynamic simulator/device with `DEVICE_ID=ABCDEF0004` + `DEVICE_KEY` -> confirm it pulls `v1`, sends `POST .../config/ack`, and DB updates `configSyncStatus = 'SYNCED'`, `appliedConfigVersion = 1`.
3. **Packet format verification:** Confirm incoming `POST /api/telemetry/ingest/ABCDEF0004` matches the exact `schemaVersion: 2` JSON shape and creates 3 rows per cycle in `sensor_readings` + 1 row in `telemetry_records`.
4. **Live reconfiguration test:** Add `CH 4` in UI and save -> verify `desiredConfigVersion` bumps to `2`, next telemetry `202` response returns `configVersion: 2`, and the device automatically pulls `v2` and begins emitting 4 entries in `sensors[]` without manual restart.
