package main

import (
	"bufio"
	"context"
	"errors"
	"log"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"

	"tiltmeter/datanormalization/internal/cache"
	"tiltmeter/datanormalization/internal/pipeline"
	"tiltmeter/datanormalization/internal/publisher"
	"tiltmeter/datanormalization/internal/receivers"
)

func loadDotEnv() {
	candidates := []string{".env", filepath.Join("..", ".env"), filepath.Join("..", "..", ".env")}
	for _, p := range candidates {
		f, err := os.Open(p)
		if err != nil {
			continue
		}
		scanner := bufio.NewScanner(f)
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			idx := strings.IndexByte(line, '=')
			if idx <= 0 {
				continue
			}
			k := strings.TrimSpace(line[:idx])
			v := strings.TrimSpace(line[idx+1:])
			if os.Getenv(k) == "" {
				_ = os.Setenv(k, v)
			}
		}
		_ = f.Close()
		break
	}
}

func envOrDefault(key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return def
}

func main() {
	loadDotEnv()

	valkey := cache.NewValkeyClient()
	defer valkey.Close()

	pub, err := publisher.NewNatsPublisher()
	if err != nil {
		log.Fatalf("❌ [DataNormalization] NATS connection failed: %v", err)
	}
	defer pub.Close()

	proc := pipeline.NewProcessor(valkey)

	// Unified single-place processor: normalize (32 steps + instrument mapping) -> publish to NATS stor_data
	ingestHandler := func(raw map[string]any, protocol string, paramDeviceID string) error {
		devID := ""
		if v, ok := raw["deviceId"].(string); ok && strings.TrimSpace(v) != "" {
			devID = strings.TrimSpace(v)
		} else if v, ok := raw["device_id"].(string); ok && strings.TrimSpace(v) != "" {
			devID = strings.TrimSpace(v)
		} else if strings.TrimSpace(paramDeviceID) != "" {
			devID = strings.TrimSpace(paramDeviceID)
		}
		if devID == "" {
			return errors.New("deviceId is required")
		}

		normalizedPayload := proc.Run(context.Background(), raw, protocol, devID)
		return pub.PublishNormalized(devID, normalizedPayload)
	}

	httpPort := envOrDefault("STREAM_HTTP_PORT", "8090")
	httpsPort := envOrDefault("STREAM_HTTPS_PORT", "8443")
	mqttPort := envOrDefault("STREAM_MQTT_PORT", "1883")
	tcpPort := envOrDefault("STREAM_TCP_PORT", "7001")
	udpPort := envOrDefault("STREAM_UDP_PORT", "7002")

	receivers.StartHTTP(httpPort, httpsPort, ingestHandler)
	receivers.StartMQTT(mqttPort, ingestHandler)
	receivers.StartTCP(tcpPort, ingestHandler)
	receivers.StartUDP(udpPort, ingestHandler)

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	<-sigCh
	log.Println("🛑 [DataNormalization] Shutting down...")
}

