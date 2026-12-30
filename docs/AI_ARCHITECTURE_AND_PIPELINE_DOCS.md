# Geotechnical & Structural Monitoring Platform — Complete System & AI Pipeline Documentation

## 1. Microservices Architecture Overview

All services run in Docker Compose (`docker-compose.yml`) and communicate asynchronously over **NATS** and **Valkey (Redis)** with **TimescaleDB (PostgreSQL 16)** for time-series and relational persistence.

```mermaid
flowchart LR
  DEV["Field Devices & Sensors\n(HTTP/HTTPS :8090, MQTT :1883, TCP :7001, UDP :7002)"] --> DN["service_data_normalization (Go)\n32-Step Pipeline + 67 Math Methods"]
  DN -->|NATS: stor_data.<deviceId>| SD["service_stor_data (Node + Drizzle ORM)\nTimescaleDB Writer + Valkey Metadata"]
  DN -->|NATS: stor_data.<deviceId>| RA["service_risk_assessment_engine (Go)\n18-Step Risk & AI/ML Pipeline"]
  RA -->|NATS: risk.assessed.<deviceId>| AG["service_alert_generation_engine (Go)\n15-Step Alert Lifecycle Engine"]
  AG -->|NATS: alerts.generated.<deviceId>\nalerts.notifications.<deviceId>| NS["service_notification (Fastify MVC + Drizzle)\nValkey Email/SMS Queue + TimescaleDB"]
  SD --> TSDB[("TimescaleDB / PostgreSQL\n:5433")]
  NS --> TSDB
  BE["backend (Fastify MVC + Drizzle ORM)\n:5001"] --> TSDB
  BE <--> VK[("Valkey / Redis\n:6379")]
  DN <--> VK
  SD <--> VK
  RA <--> VK
  AG <--> VK
  NS <--> VK
  FE["frontend (React + Nginx)\n:8080"] -->|/api, /api/ws, /uploads| BE
```

---

## 2. Service Directory & Ports

| Service | Container | Directory | Port(s) | Tech Stack |
| :--- | :--- | :--- | :--- | :--- |
| **Frontend** | `tiltmeter_frontend` | `frontend/` | `8080:80` | React, Vite, Tailwind, Nginx reverse proxy |
| **Backend API** | `tiltmeter_backend` | `backend/` | `5001:5001`, `5000:5001` | Node.js, Fastify MVC, Drizzle ORM + Sequelize, WebSocket |
| **Data Normalization** | `tiltmeter_data_normalization` | `service_data_normalization/` | `8090`, `8443`, `1883`, `7001`, `7002/udp` | Go 1.25, Mochi MQTT, Valkey, NATS |
| **Telemetry Storage** | `tiltmeter_stor_data` | `service_stor_data/` | NATS worker | Node.js, Drizzle ORM, ioredis (Valkey), TimescaleDB |
| **Risk Assessment Engine** | `tiltmeter_risk_engine` | `service_risk_assessment_engine/` | `8095:8095` | Go 1.25, Valkey, NATS |
| **Alert Generation Engine** | `tiltmeter_alert_engine` | `service_alert_generation_engine/` | `8096:8096` | Go 1.25, Valkey, NATS |
| **Notification Service** | `tiltmeter_notification` | `service_notification/` | `8097:8097` | Node.js, Fastify MVC, Drizzle ORM, Valkey Queue, Nodemailer |
| **TimescaleDB** | `tiltmeter_postgres` | — | `5433:5432` | `timescale/timescaledb:latest-pg16` |
| **Valkey (Redis)** | `tiltmeter_valkey` | — | `6379:6379` | `valkey/valkey:8-alpine` |
| **NATS Broker** | `tiltmeter_nats` | — | `4222:4222`, `8222:8222` | `nats:2-alpine` |

---

## 3. `service_data_normalization` (Go)

### Ingestion Receivers (`internal/receivers/`)
- `http.go`: HTTP (`:8090`) and optional TLS HTTPS (`:8443`), `GET /health`, `POST /api/telemetry/ingest/:deviceId`, `POST /ingest`.
- `mqtt.go`: Embedded Mochi MQTT broker (`:1883`).
- `tcp.go`: Dual-stack IPv4/IPv6 TCP listener (`:7001`).
- `udp.go`: Dual-stack IPv4/IPv6 UDP listener (`:7002`).

### 16 Disaster-Management Instrument Categories (`internal/instruments/instruments.go`)
1. `Tilt Meter` (`deg`)
2. `Inclinometer` (`mm`)
3. `Piezometer` (`kPa`)
4. `Rain Gauge` (`mm`)
5. `Water Level Sensor` (`m`)
6. `River Level Sensor` (`m`)
7. `Accelerometer` (`g`)
8. `Seismometer` (`m/s`)
9. `GPS / GNSS` (`deg`)
10. `Weather Station` (`C`)
11. `Wind Sensor` (`m/s`)
12. `Strain Gauge` (`ue`)
13. `Crack Meter` (`mm`)
14. `Soil Moisture Sensor` (`%`)
15. `Gas Detector` (`ppm`)
16. `Structural Load Sensor` (`kN`)
- Unknown/new sensor types fall back dynamically to preserving `rawType` (or `"Generic Sensor"`).

### Normalization, Outlier & Missing-Data Methods (`internal/normalize/`)
- **20 Statistical Normalization Methods** (`methods.go`):
  `minMax`, `zScore`, `standardScore`, `mean`, `maxAbs`, `decimalScaling`, `robust`, `median`, `quantile`, `rank`, `percentile`, `l1`, `l2`, `log`, `log1p`, `boxCox`, `yeoJohnson`, `power`, `gaussian`, `winsorization`.
- **20 Time-Series Normalization Methods** (`timeseries.go`):
  `movingAverage`, `sma`, `ema`, `wma`, `rollingZScore`, `rollingMinMax`, `rollingMedian`, `seasonal`, `trend`, `baseline`, `firstOrderDiff`, `secondOrderDiff`, `detrending`, `deseasonalization`, `decomposition`, `resampling`, `timeBucketAggregation`, `temporalAlignment`, `timeWeighted`, `eventBased`.
- **12 Outlier Detection & Correction Methods** (`outliers.go`):
  `zScoreOutlier`, `modifiedZScore`, `iqr`, `hampel`, `mad`, `tukeyFences`, `grubbsTest`, `isolationForest`, `lof`, `dbscan`, `oneClassSvm`, `autoencoder`.
- **15 Missing-Data Handling Methods** (`missing.go`):
  `forwardFill`, `backwardFill`, `linearInterpolation`, `polynomialInterpolation`, `splineInterpolation`, `nearestNeighbor`, `meanImputation`, `medianImputation`, `movingAverageImputation`, `timeBasedInterpolation`, `kalmanImputation`, `knnImputation`, `miceImputation`, `modelBasedImputation`, `missingDataFlagging`.

---

## 4. `service_risk_assessment_engine` (Go — 18 Steps)

- **Input**: Subscribes to `stor_data.>` on NATS + reads device/site history from Valkey (`risk:hist:<deviceId>`, `risk:persist:<deviceId>`, `risk:site:<siteId>`).
- **18 Steps** (`internal/engine/pipeline.go`):
  1. `Data quality assessment`
  2. `Signal filtering`
  3. `Baseline analysis`
  4. `Statistical analysis`
  5. `Rate-of-change analysis`
  6. `Trend analysis`
  7. `Anomaly detection`
  8. `Multi-source correlation`
  9. `Multi-device correlation`
  10. `Spatial correlation`
  11. `Temporal correlation`
  12. `Cross-parameter correlation`
  13. `Pattern recognition`
  14. `AI/ML prediction`
  15. `Risk probability calculation`
  16. `Risk scoring`
  17. `Risk classification` (`Normal`, `Low`, `Moderate`, `High`, `Critical`)
  18. `Risk decision` (`NONE`, `MONITOR`, `ALERT_DISPATCH`, `ESCALATE`)
- **Output**: Publishes `RISK_ASSESSMENT_DECISION` JSON to `risk.assessed.<deviceId>` on NATS.
- **HTTP API (`:8095`)**: `GET /health`, `POST /api/risk/evaluate`.

---

## 5. `service_alert_generation_engine` (Go — 15 Steps)

- **Input**: Strictly consumes assessed risk events (`risk.assessed.>`) from NATS.
- **15 Steps** (`internal/engine/alert_pipeline.go`):
  1. `Risk event verification`
  2. `Alert rule evaluation`
  3. `Alert condition validation`
  4. `Alert deduplication` (Valkey `alert:dedup:<deviceId>:<severity>`)
  5. `Alert grouping` (Valkey `alert:group:<groupKey>`)
  6. `Severity assignment`
  7. `Priority assignment` (`P1`–`P4`)
  8. `Alert generation`
  9. `Alert state management` (`OPEN`, `ACKNOWLEDGED`, `ESCALATED`, `RESOLVED`)
  10. `Alert escalation`
  11. `Notification dispatch`
  12. `Acknowledgement tracking`
  13. `Recovery detection`
  14. `Alert resolution`
  15. `Audit history` (Valkey `alert:audit:<deviceId>`)
- **Output**: Publishes `ALERT_GENERATED` / `ALERT_RESOLVED` to `alerts.generated.<deviceId>` and dispatch payloads to `alerts.notifications.<deviceId>`.
- **HTTP API (`:8096`)**: `GET /health`, `POST /api/alerts/evaluate`, `POST /api/alerts/:deviceId/ack`, `POST /api/alerts/:deviceId/resolve`, `GET /api/alerts/:deviceId/audit`.

---

## 6. `service_notification` (Fastify MVC + Drizzle ORM + Valkey Queue)

- **Subscriptions**: `alerts.generated.>` and `alerts.notifications.>` on NATS.
- **Persistence**: Stores alerts in TimescaleDB `alerts` hypertable and delivery status in `notification_logs` hypertable via Drizzle ORM (shared schema with `backend/src/db/schema.js`).
- **Queue**: Valkey lists `queue:notifications:email` and `queue:notifications:sms` drained by `src/services/queueWorker.js` (`nodemailer` + `SMS_WEBHOOK_URL`).
- **HTTP API (`:8097`)**:
  - `GET /health`
  - `GET /api/notifications/alerts`
  - `POST /api/notifications/alerts`
  - `PATCH /api/notifications/alerts/:alertId/state`
  - `GET /api/notifications/logs`
  - `GET /api/notifications/queue`
  - `POST /api/notifications/send`

---

## 7. Dynamic Telemetry Query API (`backend`)

- `GET /api/telemetry/parameters?deviceIds=...&sensorIds=...` — Discovers all dynamic numeric parameters on any device or sensor.
- `POST /api/telemetry/query` & `GET /api/telemetry/query` — Config-driven query supporting `singleDP` (latest) and `seriesDP` (interval-bucketed) with operators `lastDP`, `min`, `max`, `avg`, `sum`, `count`, and `all`:

```json
{
  "config": [
    { "label": "Crest X-Tilt", "devID": "TEHRI-TM-01", "sensorId": "xTilt", "operator": "avg", "precision": 3 },
    { "label": "Pore Pressure", "devID": "TEHRI-DL-01", "sensorId": "TEHRI-PZ-01", "operator": "lastDP", "color": "#0e7715", "precision": 2 }
  ],
  "startTime": 1732608000000,
  "endTime": 1798761599000,
  "timeZone": "Asia/Kolkata",
  "interval": "1h",
  "type": "seriesDP"
}
```

---

## 8. Indian Dam Monitoring Seed Package (`D:\inclinometer\seed`)

Run `node seed.js` inside `D:\inclinometer\seed` to idempotently seed **Tehri Dam (Uttarakhand, India)**:
- Organization: `THDC India Limited - Dam Safety` (`THDC-DAM`)
- Project: `Tehri Dam Structural & Geotechnical Monitoring` (`THDC-TEHRI-2026`)
- 3 Sites, 4 Structures with map polygon coordinates, 8 Devices (`192` `telemetry_records`), and 17 Instruments covering all 16 sensor categories (`600` `sensor_readings`, `16` `raw_telemetry_data`, calibrations, installations, datalogger channels, and alert rules).

