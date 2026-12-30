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

	"tiltmeter/riskassessment/internal/cache"
	"tiltmeter/riskassessment/internal/engine"
	"tiltmeter/riskassessment/internal/natsio"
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
		log.Fatalf("❌ [RiskEngine] %v", err)
	}
	defer ps.Close()

	ev := engine.NewEvaluator(valkey)
	inSub := strings.TrimSpace(os.Getenv("NATS_INPUT_SUBJECT"))
	if inSub == "" {
		inSub = "stor_data.>"
	}
	publishNormal := strings.EqualFold(os.Getenv("PUBLISH_NORMAL_EVENTS"), "true")

	sub, err := ps.Subscribe(inSub, func(data []byte) {
		var payload map[string]any
		if err := json.Unmarshal(data, &payload); err != nil {
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		event := ev.Evaluate(ctx, payload)
		if event.Severity != "Normal" || publishNormal {
			if pubErr := ps.PublishAlert(event.DeviceID, event); pubErr != nil {
				log.Printf("⚠️ [RiskEngine] Failed to publish alert for %s: %v", event.DeviceID, pubErr)
			}
		}
	})
	if err != nil {
		log.Fatalf("❌ [RiskEngine] NATS subscribe error: %v", err)
	}
	defer sub.Unsubscribe()
	log.Printf("✅ [RiskEngine] Subscribed to %q and evaluating 17-step risk pipeline", inSub)

	httpPort := strings.TrimSpace(os.Getenv("RISK_HTTP_PORT"))
	if httpPort == "" {
		httpPort = "8095"
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"OK","service":"risk-assessment-engine-go"}`))
	})
	mux.HandleFunc("/api/risk/evaluate", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
			return
		}
		body, err := io.ReadAll(io.LimitReader(r.Body, 2<<20))
		if err != nil {
			http.Error(w, `{"error":"Invalid body"}`, http.StatusBadRequest)
			return
		}
		var payload map[string]any
		if err := json.Unmarshal(body, &payload); err != nil {
			http.Error(w, `{"error":"Invalid JSON"}`, http.StatusBadRequest)
			return
		}
		event := ev.Evaluate(r.Context(), payload)
		if event.Severity != "Normal" || publishNormal {
			_ = ps.PublishAlert(event.DeviceID, event)
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(event)
	})

	srv := &http.Server{Addr: ":" + httpPort, Handler: mux}
	go func() {
		log.Printf("✅ [RiskEngine:HTTP] Listening on :%s", httpPort)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Printf("⚠️ [RiskEngine:HTTP] Server error: %v", err)
		}
	}()

	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig
	log.Println("🛑 [RiskEngine] Shutting down...")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}

