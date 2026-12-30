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
	ID             string  `json:"id"`
	Name           string  `json:"name"`
	OrganizationID *int    `json:"organizationId"`
	ProjectID      *int    `json:"projectId"`
	SiteID         string  `json:"siteId"`
	StructureID    string  `json:"structureId"`
	Latitude       float64 `json:"latitude"`
	Longitude      float64 `json:"longitude"`
}

type HistoryPoint struct {
	TimestampMs       int64   `json:"ts"`
	ResultantTilt     float64 `json:"rt"`
	TotalDisplacement float64 `json:"td"`
	Temperature       float64 `json:"temp"`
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
		log.Printf("⚠️ [RiskEngine:Valkey] Invalid VALKEY_URL (%s): %v", url, err)
		return &ValkeyClient{}
	}
	rdb := redis.NewClient(opts)
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err := rdb.Ping(ctx).Err(); err != nil {
		log.Printf("⚠️ [RiskEngine:Valkey] Connection notice: %v (running with local state fallback)", err)
	} else {
		log.Printf("✅ [RiskEngine:Valkey] Connected (%s)", url)
	}
	return &ValkeyClient{rdb: rdb}
}

func (v *ValkeyClient) GetDeviceMetadata(ctx context.Context, deviceID string) *DeviceMeta {
	if v == nil || v.rdb == nil || deviceID == "" {
		return nil
	}
	raw, err := v.rdb.Get(ctx, "meta:device:"+deviceID).Result()
	if err != nil {
		return nil
	}
	var m DeviceMeta
	if json.Unmarshal([]byte(raw), &m) != nil {
		return nil
	}
	return &m
}

func (v *ValkeyClient) PushAndGetHistory(ctx context.Context, deviceID string, pt HistoryPoint, maxLen int) []HistoryPoint {
	if maxLen <= 0 {
		maxLen = 60
	}
	fallback := []HistoryPoint{pt}
	if v == nil || v.rdb == nil || deviceID == "" {
		return fallback
	}
	key := fmt.Sprintf("risk:hist:%s", deviceID)
	if b, err := json.Marshal(pt); err == nil {
		_ = v.rdb.LPush(ctx, key, string(b)).Err()
		_ = v.rdb.LTrim(ctx, key, 0, int64(maxLen-1)).Err()
		_ = v.rdb.Expire(ctx, key, 24*time.Hour).Err()
	}
	items, err := v.rdb.LRange(ctx, key, 0, int64(maxLen-1)).Result()
	if err != nil || len(items) == 0 {
		return fallback
	}
	out := make([]HistoryPoint, 0, len(items))
	for _, s := range items {
		var hp HistoryPoint
		if json.Unmarshal([]byte(s), &hp) == nil {
			out = append(out, hp)
		}
	}
	if len(out) == 0 {
		return fallback
	}
	return out
}

func (v *ValkeyClient) UpdatePersistence(ctx context.Context, deviceID string, elevated bool) int {
	if v == nil || v.rdb == nil || deviceID == "" {
		if elevated {
			return 1
		}
		return 0
	}
	key := fmt.Sprintf("risk:persist:%s", deviceID)
	if !elevated {
		_ = v.rdb.Set(ctx, key, "0", 6*time.Hour).Err()
		return 0
	}
	val, err := v.rdb.Incr(ctx, key).Result()
	if err != nil {
		return 1
	}
	_ = v.rdb.Expire(ctx, key, 6*time.Hour).Err()
	return int(val)
}

func (v *ValkeyClient) RecordSiteAlertState(ctx context.Context, siteID, deviceID string, riskScore float64) int {
	if v == nil || v.rdb == nil || siteID == "" || deviceID == "" {
		return 0
	}
	key := fmt.Sprintf("risk:site:%s", siteID)
	if riskScore >= 35.0 {
		_ = v.rdb.HSet(ctx, key, deviceID, strconv.FormatFloat(riskScore, 'f', 2, 64)).Err()
		_ = v.rdb.Expire(ctx, key, 1*time.Hour).Err()
	} else {
		_ = v.rdb.HDel(ctx, key, deviceID).Err()
	}
	all, err := v.rdb.HGetAll(ctx, key).Result()
	if err != nil {
		return 0
	}
	count := 0
	for id := range all {
		if id != deviceID {
			count++
		}
	}
	return count
}

