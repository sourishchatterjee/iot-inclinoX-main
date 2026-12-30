package cache

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
)

type ActiveAlertState struct {
	AlertID        string  `json:"alertId"`
	DeviceID       string  `json:"deviceId"`
	GroupKey       string  `json:"groupKey"`
	Severity       string  `json:"severity"`
	Priority       string  `json:"priority"`
	State          string  `json:"state"` // OPEN, ACKNOWLEDGED, ESCALATED, RESOLVED
	RepeatCount    int     `json:"repeatCount"`
	LastRiskScore  float64 `json:"lastRiskScore"`
	AcknowledgedBy string  `json:"acknowledgedBy,omitempty"`
	AcknowledgedAt string  `json:"acknowledgedAt,omitempty"`
	CreatedAt      string  `json:"createdAt"`
	UpdatedAt      string  `json:"updatedAt"`
}

type AuditEntry struct {
	Timestamp string `json:"timestamp"`
	Action    string `json:"action"`
	State     string `json:"state"`
	Detail    string `json:"detail"`
}

type ValkeyClient struct {
	rdb        *redis.Client
	mu         sync.Mutex
	memActive  map[string]ActiveAlertState
	memDedup   map[string]time.Time
	memAudit   map[string][]AuditEntry
	memGroup   map[string][]string
}

func NewValkeyClient() *ValkeyClient {
	url := strings.TrimSpace(os.Getenv("VALKEY_URL"))
	if url == "" {
		url = "redis://localhost:6379"
	}
	v := &ValkeyClient{
		memActive: make(map[string]ActiveAlertState),
		memDedup:  make(map[string]time.Time),
		memAudit:  make(map[string][]AuditEntry),
		memGroup:  make(map[string][]string),
	}
	opts, err := redis.ParseURL(url)
	if err != nil {
		log.Printf("⚠️ [AlertEngine:Valkey] Invalid VALKEY_URL (%s): %v", url, err)
		return v
	}
	rdb := redis.NewClient(opts)
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err := rdb.Ping(ctx).Err(); err != nil {
		log.Printf("⚠️ [AlertEngine:Valkey] Connection notice: %v (using in-memory state fallback)", err)
		return v
	}
	log.Printf("✅ [AlertEngine:Valkey] Connected (%s)", url)
	v.rdb = rdb
	return v
}

func (v *ValkeyClient) CheckAndSetDedup(ctx context.Context, deviceID, severity string, ttlSec int) bool {
	if ttlSec <= 0 {
		ttlSec = 60
	}
	key := fmt.Sprintf("alert:dedup:%s:%s", deviceID, severity)
	if v.rdb != nil {
		ok, err := v.rdb.SetNX(ctx, key, "1", time.Duration(ttlSec)*time.Second).Result()
		if err == nil {
			return !ok
		}
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	if exp, ok := v.memDedup[key]; ok && time.Now().Before(exp) {
		return true
	}
	v.memDedup[key] = time.Now().Add(time.Duration(ttlSec) * time.Second)
	return false
}

func (v *ValkeyClient) GetActiveAlert(ctx context.Context, deviceID string) (*ActiveAlertState, bool) {
	if v.rdb != nil {
		raw, err := v.rdb.Get(ctx, "alert:active:"+deviceID).Result()
		if err == nil {
			var st ActiveAlertState
			if json.Unmarshal([]byte(raw), &st) == nil {
				return &st, true
			}
		}
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	if st, ok := v.memActive[deviceID]; ok {
		cp := st
		return &cp, true
	}
	return nil, false
}

func (v *ValkeyClient) SaveActiveAlert(ctx context.Context, st ActiveAlertState) {
	if v.rdb != nil {
		if b, err := json.Marshal(st); err == nil {
			_ = v.rdb.Set(ctx, "alert:active:"+st.DeviceID, string(b), 24*time.Hour).Err()
		}
	}
	v.mu.Lock()
	v.memActive[st.DeviceID] = st
	v.mu.Unlock()
}

func (v *ValkeyClient) DeleteActiveAlert(ctx context.Context, deviceID string) {
	if v.rdb != nil {
		_ = v.rdb.Del(ctx, "alert:active:"+deviceID).Err()
	}
	v.mu.Lock()
	delete(v.memActive, deviceID)
	v.mu.Unlock()
}

func (v *ValkeyClient) AddToGroup(ctx context.Context, groupKey, deviceID string) int {
	if groupKey == "" || deviceID == "" {
		return 1
	}
	if v.rdb != nil {
		key := "alert:group:" + groupKey
		_ = v.rdb.SAdd(ctx, key, deviceID).Err()
		_ = v.rdb.Expire(ctx, key, 2*time.Hour).Err()
		if n, err := v.rdb.SCard(ctx, key).Result(); err == nil {
			return int(n)
		}
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	list := v.memGroup[groupKey]
	for _, d := range list {
		if d == deviceID {
			return len(list)
		}
	}
	list = append(list, deviceID)
	v.memGroup[groupKey] = list
	return len(list)
}

func (v *ValkeyClient) AppendAudit(ctx context.Context, deviceID string, entry AuditEntry) {
	if v.rdb != nil {
		key := "alert:audit:" + deviceID
		if b, err := json.Marshal(entry); err == nil {
			_ = v.rdb.LPush(ctx, key, string(b)).Err()
			_ = v.rdb.LTrim(ctx, key, 0, 99).Err()
			_ = v.rdb.Expire(ctx, key, 7*24*time.Hour).Err()
		}
	}
	v.mu.Lock()
	v.memAudit[deviceID] = append([]AuditEntry{entry}, v.memAudit[deviceID]...)
	if len(v.memAudit[deviceID]) > 100 {
		v.memAudit[deviceID] = v.memAudit[deviceID][:100]
	}
	v.mu.Unlock()
}

func (v *ValkeyClient) GetAudit(ctx context.Context, deviceID string) []AuditEntry {
	if v.rdb != nil {
		items, err := v.rdb.LRange(ctx, "alert:audit:"+deviceID, 0, 49).Result()
		if err == nil && len(items) > 0 {
			out := make([]AuditEntry, 0, len(items))
			for _, s := range items {
				var e AuditEntry
				if json.Unmarshal([]byte(s), &e) == nil {
					out = append(out, e)
				}
			}
			return out
		}
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	cp := make([]AuditEntry, len(v.memAudit[deviceID]))
	copy(cp, v.memAudit[deviceID])
	return cp
}

