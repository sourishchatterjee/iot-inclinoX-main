package receivers

import (
	"bytes"
	"encoding/json"
	"log"
	"strings"

	mqtt "github.com/mochi-mqtt/server/v2"
	"github.com/mochi-mqtt/server/v2/hooks/auth"
	"github.com/mochi-mqtt/server/v2/listeners"
	"github.com/mochi-mqtt/server/v2/packets"
)

type mqttIngestHook struct {
	mqtt.HookBase
	handler IngestHandler
}

func (h *mqttIngestHook) ID() string { return "datanormalization-mqtt-hook" }

func (h *mqttIngestHook) Provides(b byte) bool {
	return bytes.Contains([]byte{mqtt.OnPublish}, []byte{b})
}

func (h *mqttIngestHook) OnPublish(cl *mqtt.Client, pk packets.Packet) (packets.Packet, error) {
	if strings.HasPrefix(pk.TopicName, "$SYS/") {
		return pk, nil
	}
	var payload map[string]any
	if err := json.Unmarshal(pk.Payload, &payload); err == nil && payload != nil {
		parts := strings.Split(strings.Trim(pk.TopicName, "/"), "/")
		topicDevID := ""
		if len(parts) >= 2 {
			topicDevID = parts[1]
		}
		_ = h.handler(payload, "mqtt", topicDevID)
	}
	return pk, nil
}

func StartMQTT(port string, handler IngestHandler) {
	server := mqtt.New(nil)
	_ = server.AddHook(new(auth.AllowHook), nil)
	_ = server.AddHook(&mqttIngestHook{handler: handler}, nil)

	tcp := listeners.NewTCP(listeners.Config{
		ID:      "mqtt-tcp",
		Address: ":" + port,
	})
	if err := server.AddListener(tcp); err != nil {
		log.Printf("❌ [DataNormalization:MQTT] Listener error: %v", err)
		return
	}

	go func() {
		log.Printf("✅ [DataNormalization:MQTT] Broker listening on [::]:%s", port)
		if err := server.Serve(); err != nil {
			log.Printf("❌ [DataNormalization:MQTT] Serve error: %v", err)
		}
	}()
}

