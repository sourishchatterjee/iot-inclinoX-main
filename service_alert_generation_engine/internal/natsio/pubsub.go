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
	conn          *nats.Conn
	alertSubject  string
	notifySubject string
}

func NewPubSub() (*PubSub, error) {
	url := strings.TrimSpace(os.Getenv("NATS_URL"))
	if url == "" {
		url = nats.DefaultURL
	}
	alertSub := strings.TrimSpace(os.Getenv("NATS_ALERT_SUBJECT"))
	if alertSub == "" {
		alertSub = "alerts.generated"
	}
	notifySub := strings.TrimSpace(os.Getenv("NATS_NOTIFY_SUBJECT"))
	if notifySub == "" {
		notifySub = "alerts.notifications"
	}

	var nc *nats.Conn
	var err error
	for i := 0; i < 15; i++ {
		nc, err = nats.Connect(url,
			nats.Name("alert-generation-engine-go"),
			nats.MaxReconnects(-1),
			nats.ReconnectWait(2*time.Second),
		)
		if err == nil {
			break
		}
		log.Printf("⏳ [AlertEngine:NATS] Waiting for NATS (%s): %v", url, err)
		time.Sleep(2 * time.Second)
	}
	if err != nil {
		return nil, fmt.Errorf("nats connect failed: %w", err)
	}
	log.Printf("✅ [AlertEngine:NATS] Connected (%s), publishing to %q & %q", url, alertSub+".<deviceId>", notifySub+".<deviceId>")
	return &PubSub{conn: nc, alertSubject: alertSub, notifySubject: notifySub}, nil
}

func (p *PubSub) Subscribe(subject string, handler func(data []byte)) (*nats.Subscription, error) {
	return p.conn.Subscribe(subject, func(msg *nats.Msg) {
		handler(msg.Data)
	})
}

func (p *PubSub) PublishAlert(deviceID string, alert any) error {
	if p == nil || p.conn == nil {
		return fmt.Errorf("nats connection not ready")
	}
	b, err := json.Marshal(alert)
	if err != nil {
		return err
	}
	sub := p.alertSubject
	if deviceID != "" {
		sub = p.alertSubject + "." + deviceID
	}
	return p.conn.Publish(sub, b)
}

func (p *PubSub) PublishNotification(deviceID string, note any) error {
	if p == nil || p.conn == nil {
		return fmt.Errorf("nats connection not ready")
	}
	b, err := json.Marshal(note)
	if err != nil {
		return err
	}
	sub := p.notifySubject
	if deviceID != "" {
		sub = p.notifySubject + "." + deviceID
	}
	return p.conn.Publish(sub, b)
}

func (p *PubSub) Close() {
	if p != nil && p.conn != nil {
		p.conn.Drain()
		p.conn.Close()
	}
}

