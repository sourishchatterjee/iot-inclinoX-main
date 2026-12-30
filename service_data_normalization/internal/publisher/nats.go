package publisher

import (
	"encoding/json"
	"log"
	"os"
	"strings"
	"time"

	"github.com/nats-io/nats.go"
)

type NatsPublisher struct {
	conn    *nats.Conn
	subject string
}

func NewNatsPublisher() (*NatsPublisher, error) {
	url := strings.TrimSpace(os.Getenv("NATS_URL"))
	if url == "" {
		url = nats.DefaultURL
	}
	subject := strings.TrimSpace(os.Getenv("NATS_SUBJECT"))
	if subject == "" {
		subject = "stor_data"
	}

	nc, err := nats.Connect(
		url,
		nats.Name("datanormalization-go-publisher"),
		nats.RetryOnFailedConnect(true),
		nats.MaxReconnects(-1),
		nats.ReconnectWait(2*time.Second),
	)
	if err != nil {
		return nil, err
	}

	log.Printf("✅ [NATS] Connected (%s), publishing to %q", url, subject+".<deviceId>")
	return &NatsPublisher{conn: nc, subject: subject}, nil
}

func (p *NatsPublisher) PublishNormalized(deviceID string, payload map[string]any) error {
	if p == nil || p.conn == nil {
		return nil
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	subj := p.subject
	if deviceID != "" {
		subj = p.subject + "." + deviceID
	}
	return p.conn.Publish(subj, data)
}

func (p *NatsPublisher) Close() {
	if p != nil && p.conn != nil {
		_ = p.conn.Drain()
	}
}

