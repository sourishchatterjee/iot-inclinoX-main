package main

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"tiltmeter/alertgeneration/internal/cache"
	"tiltmeter/alertgeneration/internal/engine"
	"tiltmeter/alertgeneration/internal/natsio"
)

func loadEnvFile(path string) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if idx := strings.IndexByte(line, '='); idx > 0 {
			k := strings.TrimSpace(line[:idx])
			v := strings.TrimSpace(line[idx+1:])
			if os.Getenv(k) == "" {
				_ = os.Setenv(k, v)
			}
		}
	}
}

func main() {
	loadEnvFile(".env")

	valkey := cache.NewValkeyClient()
	ps, err := natsio.NewPubSub()
	if err != nil {
		log.Fatalf("❌ [AlertEngine] %v", err)
	}
	defer ps.Close()

	proc := engine.NewProcessor(valkey)
	inSub := strings.TrimSpace(os.Getenv("NATS_INPUT_SUBJECT"))
	if inSub == "" {
		inSub = "risk.assessed.>"
	}

	sub, err := ps.Subscribe(inSub, func(data []byte) {
		var risk engine.RiskAssessmentInput
		if err := json.Unmarshal(data, &risk); err != nil {
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		res := proc.ProcessRiskEvent(ctx, risk)
		if res.PublishAlert && res.Alert != nil {
			if err := ps.PublishAlert(risk.DeviceID, res.Alert); err != nil {
				log.Printf("⚠️ [AlertEngine] Failed to publish alert for %s: %v", risk.DeviceID, err)
			}
		}
		if res.PublishNotification && res.Notification != nil {
			_ = ps.PublishNotification(risk.DeviceID, res.Notification)
		}
	})
	if err != nil {
		log.Fatalf("❌ [AlertEngine] NATS subscribe error: %v", err)
	}
	defer sub.Unsubscribe()
	log.Printf("✅ [AlertEngine] Subscribed strictly to assessed risk events %q (15-step pipeline)", inSub)

	httpPort := strings.TrimSpace(os.Getenv("ALERT_HTTP_PORT"))
	if httpPort == "" {
		httpPort = "8096"
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"OK","service":"alert-generation-engine-go"}`))
	})
	mux.HandleFunc("/api/alerts/evaluate", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
			return
		}
		body, err := io.ReadAll(io.LimitReader(r.Body, 2<<20))
		if err != nil {
			http.Error(w, `{"error":"Invalid body"}`, http.StatusBadRequest)
			return
		}
		var risk engine.RiskAssessmentInput
		if err := json.Unmarshal(body, &risk); err != nil {
			http.Error(w, `{"error":"Invalid JSON"}`, http.StatusBadRequest)
			return
		}
		res := proc.ProcessRiskEvent(r.Context(), risk)
		if res.PublishAlert && res.Alert != nil {
			_ = ps.PublishAlert(risk.DeviceID, res.Alert)
		}
		if res.PublishNotification && res.Notification != nil {
			_ = ps.PublishNotification(risk.DeviceID, res.Notification)
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(res)
	})
	mux.HandleFunc("/api/alerts/", func(w http.ResponseWriter, r *http.Request) {
		parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
		if len(parts) < 4 {
			http.NotFound(w, r)
			return
		}
		deviceID, action := parts[2], parts[3]
		w.Header().Set("Content-Type", "application/json")
		switch action {
		case "ack":
			st, ok := proc.Acknowledge(r.Context(), deviceID, "operator")
			if !ok {
				http.Error(w, `{"error":"No active alert"}`, http.StatusNotFound)
				return
			}
			_ = json.NewEncoder(w).Encode(st)
		case "resolve":
			st, ok := proc.Resolve(r.Context(), deviceID, "operator")
			if !ok {
				http.Error(w, `{"error":"No active alert"}`, http.StatusNotFound)
				return
			}
			_ = json.NewEncoder(w).Encode(st)
		case "audit":
			_ = json.NewEncoder(w).Encode(valkey.GetAudit(r.Context(), deviceID))
		default:
			http.NotFound(w, r)
		}
	})

	srv := &http.Server{Addr: ":" + httpPort, Handler: mux}
	go func() {
		log.Printf("✅ [AlertEngine:HTTP] Listening on :%s", httpPort)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Printf("⚠️ [AlertEngine:HTTP] Server error: %v", err)
		}
	}()

	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig
	log.Println("🛑 [AlertEngine] Shutting down...")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}

