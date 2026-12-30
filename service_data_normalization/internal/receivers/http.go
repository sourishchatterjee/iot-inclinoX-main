package receivers

import (
	"encoding/json"
	"io"
	"log"
	"net/http"
	"os"
	"strings"
)

func StartHTTP(httpPort, httpsPort string, handler IngestHandler) {
	mux := http.NewServeMux()

	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"OK","service":"datanormalization-go"}`))
	})

	ingestFn := func(proto string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodPost {
				http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
				return
			}
			body, err := io.ReadAll(io.LimitReader(r.Body, 5<<20))
			if err != nil {
				http.Error(w, `{"error":"Failed to read body"}`, http.StatusBadRequest)
				return
			}
			var payload map[string]any
			if err := json.Unmarshal(body, &payload); err != nil {
				http.Error(w, `{"error":"Invalid JSON"}`, http.StatusBadRequest)
				return
			}

			paramID := ""
			parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
			if len(parts) > 0 {
				last := parts[len(parts)-1]
				if last != "ingest" {
					paramID = last
				}
			}

			if err := handler(payload, proto, paramID); err != nil {
				http.Error(w, `{"error":"`+err.Error()+`"}`, http.StatusBadRequest)
				return
			}

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusAccepted)
			_, _ = w.Write([]byte(`{"statusCode":202,"status":"normalized_and_published"}`))
		}
	}

	mux.HandleFunc("/ingest", ingestFn("http"))
	mux.HandleFunc("/ingest/", ingestFn("http"))
	mux.HandleFunc("/api/telemetry/ingest", ingestFn("http"))
	mux.HandleFunc("/api/telemetry/ingest/", ingestFn("http"))

	go func() {
		log.Printf("✅ [DataNormalization:HTTP] Listening on [::]:%s", httpPort)
		if err := http.ListenAndServe(":"+httpPort, mux); err != nil {
			log.Printf("❌ [DataNormalization:HTTP] Error: %v", err)
		}
	}()

	certPath := strings.TrimSpace(os.Getenv("SSL_CERT_PATH"))
	keyPath := strings.TrimSpace(os.Getenv("SSL_KEY_PATH"))
	if certPath != "" && keyPath != "" {
		if _, err := os.Stat(certPath); err == nil {
			if _, err2 := os.Stat(keyPath); err2 == nil {
				go func() {
					log.Printf("✅ [DataNormalization:HTTPS] Listening on [::]:%s", httpsPort)
					if err := http.ListenAndServeTLS(":"+httpsPort, certPath, keyPath, mux); err != nil {
						log.Printf("❌ [DataNormalization:HTTPS] Error: %v", err)
					}
				}()
			}
		}
	}
}

