Here is the end-to-end architecture showing how data flows from field devices/simulators through ingestion, normalization, message brokering, time-series storage, the backend API, and the React UI.

Device / Simulator
   │  (HTTP/HTTPS :8090/:8443, MQTT :1883, TCP :7001, UDP :7002)
   ▼
Go DataNormalization (:8090) ◄──── reads/updates ────► Valkey Cache (:6379)
   │                                                       ▲
   │ publishes normalized JSON                             │ syncs metadata on boot
   │ to NATS subject: stor_data.<deviceId>                 │ (meta:device, meta:sensor,
   ▼                                                       │  meta:gateway:channels)
NATS Broker (:4222)                                        │
   │                                                       │
   ▼ subscribes to "stor_data" & "stor_data.>"             │
stor_data Worker (Node.js)                                 │
   │                                                        │
   ▼ inserts / upserts                                     │
TimescaleDB / PostgreSQL 16 (:5432 inside Docker, :5433 host)
   ▲
   │ queries (Sequelize + Drizzle ORM)
   │
Fastify Backend API & WebSocket (:5001)
   ▲
   │ HTTP (/api/*) & WebSocket (/api/ws/*) via Nginx (:8080) or Vite
   │
React Frontend
1. Services & Infrastructure (docker-compose.yml)
Service	Container / Tech	Ports	Role
data_normalization	Go (tiltmeter/datanormalization)	8090 (HTTP), 8443 (HTTPS), 1883 (MQTT), 7001 (TCP), 7002/udp (UDP)	Multi-protocol ingestion gateway & 28-step telemetry normalizer
valkey	Valkey 8 (Redis-compatible)	6379	Fast in-memory cache for device/sensor metadata, deduplication & Kalman filter state
nats	NATS 2	4222 (client), 8222 (monitor)	Decoupled pub/sub message bus carrying normalized telemetry on stor_data.<deviceId>
stor_data	Node.js worker	—	Consumes NATS stor_data messages and writes to TimescaleDB/PostgreSQL
postgres	PostgreSQL 16 + TimescaleDB	5433 (host) → 5432 (container)	Stores relational config (devices, instruments, etc.) and time-series hypertables
backend	Node.js Fastify + Cluster	5001 (and 5000 mapped)	REST API, auth/JWT, metadata management, dynamic telemetry queries, scheduled reports & WebSockets
frontend	React + Vite + Nginx	8080 (Nginx) / 5173 (Vite dev)	Dashboard, 3D Digital Twin, Trends, Reports, and proxies /api/* & /api/ws/* to backend:5001 (nginx.conf)
2. Step-by-Step Data Flow
Step A: Device / Simulator Sends Raw Telemetry
Devices, dataloggers, or the simulator (digitalTwin4Simulator.js) send JSON packets to DataNormalization (main.go):
HTTP/HTTPS (http.go): POST /ingest, /ingest/:deviceId, /api/telemetry/ingest, or /api/telemetry/ingest/:deviceId on port 8090 (8443 if TLS cert/key env vars are set) → returns 202 Accepted.
MQTT (mqtt.go): Embedded Mochi MQTT broker on port 1883 (topic/<deviceId>/... extracts parts[1] as fallback deviceId).
TCP (IPv4/IPv6) (tcp.go): Line-delimited JSON on port 7001.
UDP (IPv4/IPv6) (udp.go): Single-datagram JSON on 0.0.0.0:7002 and [::]:7002.
Step B: Normalization & Enrichment in Go (DataNormalization)

Every incoming packet goes through Processor.Run() (pipeline.go):

Identification & Classification: Extracts deviceId (or device_id / URL/topic param), looks up cached metadata from Valkey (meta:device:<deviceId> via valkey.go), and classifies the instrument range/unit rules.
Parsing & Timestamp Guard: Reads flat or nested fields (tilt, angleDelta, displacement, environment, power, network), parses/clamps timestamps (>5 min future clock drift resets to server UTC now), and tracks missing/out-of-range fields.
Deduplication (Valkey): Uses SET NX on norm:dup:<deviceId>:<tsISO>:<seqID> with a 10-minute TTL (valkey.go).
Calibration, Thermal Compensation & Kalman Filtering: Applies reference-zero offsets + temperature compensation, then updates rolling Kalman/EMA state in Valkey (norm:kalman:<deviceId>:<metric>) for xTilt and yTilt.
Derived Metrics, Quality & Enrichment: Computes resultantTilt and gauge-length displacement (xDisplacement, yDisplacement, totalDisplacement), assigns a qualityScore (0–100) and severity (Normal, Warning, Critical), and attaches project/site/structure metadata plus the auditSteps array.
Preserves Everything: Emits a combined payload containing both normalized top-level values and the original rawPayload (including any nested sensors[] / channels[] array) plus normalized metadata.
Step C: NATS Pub/Sub
DataNormalization publishes the JSON output to NATS on subject stor_data.<deviceId> (nats.go).
Step D: Persistence in stor_data → TimescaleDB
stor_data/src/index.js subscribes to "stor_data" and "stor_data.>".
On startup (initTimescaleTables), it ensures the timescaledb extension and hypertables (telemetry_records, sensor_readings, raw_telemetry_data) exist.
For each message, storeTelemetryToTimescale() writes to five targets (stor_data/src/index.js):
devices (UPDATE): Updates the live device snapshot (xTilt, yTilt, zTilt, resultantTilt, displacements, temperature, battery, signalStrength, alarmActive, motionClassification, lastSeen).
telemetry_records (INSERT): Appends the device-level time-series row + JSONB snapshots (tilt, displacement, environment, power, network, rawPayload).
raw_telemetry_data (UPSERT): Stores the untouched raw payload, ingestProtocol, sensorCategory, qualityScore, severity, and normalizedMeta.
sensor_readings (UPSERT per sensor): Unpacks nested sensors[] / sensorPackets[] / channels (resolving instrumentId via datalogger_channels if only channelCode was sent) or top-level instrumentId into individual time-series rows.
instruments (UPDATE per sensor): Updates lastValue, lastRawValue, lastUnit, lastRawUnit, lastReadingAt, alarmActive, and latestTelemetry JSONB so sensor lists and 3D Digital Twin views have immediate latest readings.
3. Fastify Backend & Metadata Sync (server.js)
Startup & Clustering: Can run either in standalone mode or multi-process Node cluster mode (CLUSTER_ENABLED, capped at up to 4 workers). On boot it initializes:
Sequelize (relational models: organizations, projects, sites, structures, devices, instruments, users, tickets, custom reports).
Drizzle ORM (drizzle.js) + initTimescaleHypertables() (timescaleService.js).
Valkey Sync (syncAllMetadataToValkey() in valkeyService.js): Pushes meta:device:<id>, meta:sensor:<id>, meta:gateway:<id>, and meta:gateway:channels:<id> into Valkey so Go DataNormalization always has fresh calibration/project/channel metadata without hitting PostgreSQL on every packet.
Custom Report Scheduler: Polls daily IST schedules every 30s (startCustomReportScheduler()) and snapshots latest device + sensor_readings values into custom_report_entries.
Telemetry Query APIs (telemetry.routes.js):
GET /api/telemetry/:deviceId & /latest: Fetches device history/latest rows from telemetry_records.
GET /api/telemetry/sensor/:instrumentId (and /api/sensors/:instrumentId/telemetry): Queries sensor_readings via Drizzle ORM.
POST/GET /api/telemetry/query & GET /api/telemetry/parameters: Dynamic telemetry query engine supporting time buckets (interval) and aggregations (min, max, avg, sum, count, lastDP).
WebSockets: Exposes /ws/telemetry and /api/ws/telemetry for connected UI clients. (Note: because telemetry ingestion now happens in DataNormalization → NATS → stor_data outside Fastify, REST polling in the frontend keeps charts/devices/sensors synchronized with TimescaleDB.)
4. React Frontend (apiClient.js)
Behind Nginx (nginx.conf), all /api/* and /api/ws/* calls proxy to backend:5001.
Device views (DevicesPage, DeviceDetailPage, TrendsPage, ReportsPage) pull device telemetry via /api/devices and /api/telemetry/:deviceId.
Connected sensor/instrument views (DigitalTwinSensorPopup, MergedSensorDataDrawer, Instrumentation pages) read /api/instruments (which overlays latest sensor_readings) and /api/telemetry/sensor/:instrumentId.