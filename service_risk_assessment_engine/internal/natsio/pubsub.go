package natsio

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"github.com/nats-io/nats.go"
)

type PubSub struct {
	conn         *nats.Conn
	alertSubject string
}

func NewPubSub() (*PubSub, error) {
	url := strings.TrimSpace(os.Getenv("NATS_URL"))
	if url == "" {
		url = nats.DefaultURL
	}
	alertSub := strings.TrimSpace(os.Getenv("NATS_ALERT_SUBJECT"))
	if alertSub == "" {
		alertSub = "risk.assessed"
	}

	var nc *nats.Conn
	var err error
	for i := 0; i < 15; i++ {
		nc, err = nats.Connect(url,
			nats.Name("risk-assessment-engine-go"),
			nats.MaxReconnects(-1),
			nats.ReconnectWait(2*time.Second),
		)
		if err == nil {
			break
		}
		log.Printf("⏳ [RiskEngine:NATS] Waiting for NATS (%s): %v", url, err)
		time.Sleep(2 * time.Second)
	}
	if err != nil {
		return nil, fmt.Errorf("nats connect failed: %w", err)
	}
	log.Printf("✅ [RiskEngine:NATS] Connected (%s), publishing alerts to %q", url, alertSub+".<deviceId>")
	return &PubSub{conn: nc, alertSubject: alertSub}, nil
}

func (p *PubSub) Subscribe(subject string, handler func(data []byte)) (*nats.Subscription, error) {
	return p.conn.Subscribe(subject, func(msg *nats.Msg) {
		handler(msg.Data)
	})
}

func (p *PubSub) PublishAlert(deviceID string, event any) error {
	if p == nil || p.conn == nil {
		return fmt.Errorf("nats connection not ready")
	}
	payload, err := json.Marshal(event)
	if err != nil {
		return err
	}
	sub := p.alertSubject
	if deviceID != "" {
		sub = p.alertSubject + "." + deviceID
	}
	return p.conn.Publish(sub, payload)
}

func (p *PubSub) Close() {
	if p != nil && p.conn != nil {
		p.conn.Drain()
		p.conn.Close()
	}
}

