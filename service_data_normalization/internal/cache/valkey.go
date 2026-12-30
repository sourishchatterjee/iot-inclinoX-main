package cache

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/redis/go-redis/v9"
)

type DeviceMeta struct {
	ID               string   `json:"id"`
	Name             string   `json:"name"`
	SensorType       string   `json:"sensorType"`
	OrganizationID   *int     `json:"organizationId"`
	ProjectID        *int     `json:"projectId"`
	SiteID           *string  `json:"siteId"`
	StructureID      *string  `json:"structureId"`
	Latitude         *float64 `json:"latitude"`
	Longitude        *float64 `json:"longitude"`
	Status           string   `json:"status"`
	SleepCount       int      `json:"sleep_count"`
	WakeCount        int      `json:"wake_count"`
	Calibrate        bool     `json:"calibrate"`
	HasReferenceZero bool     `json:"hasReferenceZero"`
	GaugeLengthMm    float64  `json:"gaugeLength_mm"`
	RefThetaX        float64  `json:"refThetaX"`
	RefThetaY        float64  `json:"refThetaY"`
	RefThetaZ        float64  `json:"refThetaZ"`
}

type SensorMeta struct {
	ID           string                 `json:"id"`
	Name         string                 `json:"name"`
	SensorType   string                 `json:"sensorType"`
	DeviceID     string                 `json:"deviceId"`
	DataloggerID string                 `json:"dataloggerId"`
	Thresholds   map[string]any         `json:"thresholds"`
	Calibration  map[string]any         `json:"calibration"`
	LastUnit     string                 `json:"lastUnit"`
	Status       string                 `json:"status"`
	Extra        map[string]any         `json:"-"`
}

type ValkeyClient struct {
	rdb *redis.Client
}

func NewValkeyClient() *ValkeyClient {
	url := strings.TrimSpace(os.Getenv("VALKEY_URL"))
	if url == "" {
		url = "redis://localhost:6379"
	}
	opts, err := redis.ParseURL(url)
	if err != nil {
		opts = &redis.Options{Addr: "localhost:6379"}
	}
	opts.DialTimeout = 2 * time.Second
	opts.ReadTimeout = 2 * time.Second
	opts.WriteTimeout = 2 * time.Second

	rdb := redis.NewClient(opts)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if err := rdb.Ping(ctx).Err(); err != nil {
		log.Printf("ℹ️ [Valkey] Unavailable at startup (%s): %v (continuing gracefully)", url, err)
	} else {
		log.Printf("✅ [Valkey] Connected (%s)", url)
	}

	return &ValkeyClient{rdb: rdb}
}

func (v *ValkeyClient) Close() {
	if v != nil && v.rdb != nil {
		_ = v.rdb.Close()
	}
}

func (v *ValkeyClient) GetDeviceMetadata(ctx context.Context, deviceID string) (*DeviceMeta, error) {
	if v == nil || v.rdb == nil || deviceID == "" {
		return nil, nil
	}
	raw, err := v.rdb.Get(ctx, "meta:device:"+deviceID).Result()
	if err != nil {
		return nil, err
	}
	var meta DeviceMeta
	if err := json.Unmarshal([]byte(raw), &meta); err != nil {
		return nil, err
	}
	return &meta, nil
}

func (v *ValkeyClient) GetSensorMetadata(ctx context.Context, sensorID string) (*SensorMeta, error) {
	if v == nil || v.rdb == nil || sensorID == "" {
		return nil, nil
	}
	raw, err := v.rdb.Get(ctx, "meta:sensor:"+sensorID).Result()
	if err != nil {
		return nil, err
	}
	var meta SensorMeta
	if err := json.Unmarshal([]byte(raw), &meta); err != nil {
		return nil, err
	}
	return &meta, nil
}

func (v *ValkeyClient) GetGatewayChannels(ctx context.Context, gatewayID string) ([]map[string]any, error) {
	if v == nil || v.rdb == nil || gatewayID == "" {
		return nil, nil
	}
	raw, err := v.rdb.Get(ctx, "meta:gateway:channels:"+gatewayID).Result()
	if err != nil {
		return nil, err
	}
	var channels []map[string]any
	if err := json.Unmarshal([]byte(raw), &channels); err != nil {
		return nil, err
	}
	return channels, nil
}

// CheckAndMarkDuplicate implements Step 14 (Device ID + Timestamp + Sequence ID) using Valkey SET NX.
func (v *ValkeyClient) CheckAndMarkDuplicate(ctx context.Context, deviceID, tsISO, seqID string) bool {
	if v == nil || v.rdb == nil || deviceID == "" {
		return false
	}
	key := fmt.Sprintf("norm:dup:%s:%s:%s", deviceID, tsISO, seqID)
	ok, err := v.rdb.SetNX(ctx, key, "1", 10*time.Minute).Result()
	if err != nil {
		return false
	}
	return !ok
}

// GetAndUpdateKalmanState stores rolling Kalman/EMA state per device+metric in Valkey.
func (v *ValkeyClient) GetAndUpdateKalmanState(ctx context.Context, deviceID, metric string, measurement float64) float64 {
	if v == nil || v.rdb == nil || deviceID == "" {
		return measurement
	}
	key := fmt.Sprintf("norm:kalman:%s:%s", deviceID, metric)
	type kState struct {
		X float64 `json:"x"`
		P float64 `json:"p"`
	}
	var st kState
	raw, err := v.rdb.Get(ctx, key).Result()
	if err != nil || json.Unmarshal([]byte(raw), &st) != nil {
		st = kState{X: measurement, P: 1.0}
	} else {
		q := 0.01 // process noise
		r := 0.1  // measurement noise
		st.P += q
		k := st.P / (st.P + r)
		st.X = st.X + k*(measurement-st.X)
		st.P = (1.0 - k) * st.P
	}
	if b, err := json.Marshal(st); err == nil {
		_ = v.rdb.Set(ctx, key, string(b), 24*time.Hour).Err()
	}
	return st.X
}

// PushAndGetWindow maintains a rolling numerical window per device+metric in Valkey for statistical normalization.
func (v *ValkeyClient) PushAndGetWindow(ctx context.Context, deviceID, metric string, val float64, maxLen int) []float64 {
	if maxLen <= 0 {
		maxLen = 100
	}
	if v == nil || v.rdb == nil || deviceID == "" {
		return []float64{val}
	}
	key := fmt.Sprintf("norm:win:%s:%s", deviceID, metric)
	_ = v.rdb.LPush(ctx, key, strconv.FormatFloat(val, 'f', -1, 64)).Err()
	_ = v.rdb.LTrim(ctx, key, 0, int64(maxLen-1)).Err()
	_ = v.rdb.Expire(ctx, key, 24*time.Hour).Err()

	rawItems, err := v.rdb.LRange(ctx, key, 0, int64(maxLen-1)).Result()
	if err != nil || len(rawItems) == 0 {
		return []float64{val}
	}
	out := make([]float64, 0, len(rawItems))
	for _, s := range rawItems {
		if f, err := strconv.ParseFloat(s, 64); err == nil {
			out = append(out, f)
		}
	}
	if len(out) == 0 {
		return []float64{val}
	}
	return out
}

type TimedPoint struct {
	TimestampMs int64   `json:"ts"`
	Value       float64 `json:"v"`
}

// PushAndGetTimedWindow maintains a rolling timestamped window per device+metric in Valkey.
func (v *ValkeyClient) PushAndGetTimedWindow(ctx context.Context, deviceID, metric string, tsMs int64, val float64, maxLen int) []TimedPoint {
	if maxLen <= 0 {
		maxLen = 100
	}
	fallback := []TimedPoint{{TimestampMs: tsMs, Value: val}}
	if v == nil || v.rdb == nil || deviceID == "" {
		return fallback
	}
	key := fmt.Sprintf("norm:tswin:%s:%s", deviceID, metric)
	if b, err := json.Marshal(TimedPoint{TimestampMs: tsMs, Value: val}); err == nil {
		_ = v.rdb.LPush(ctx, key, string(b)).Err()
		_ = v.rdb.LTrim(ctx, key, 0, int64(maxLen-1)).Err()
		_ = v.rdb.Expire(ctx, key, 24*time.Hour).Err()
	}

	rawItems, err := v.rdb.LRange(ctx, key, 0, int64(maxLen-1)).Result()
	if err != nil || len(rawItems) == 0 {
		return fallback
	}
	out := make([]TimedPoint, 0, len(rawItems))
	for _, s := range rawItems {
		var pt TimedPoint
		if json.Unmarshal([]byte(s), &pt) == nil {
			out = append(out, pt)
		}
	}
	if len(out) == 0 {
		return fallback
	}
	return out
}

