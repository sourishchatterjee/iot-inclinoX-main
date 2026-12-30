package engine

import (
	"context"
	"testing"

	"tiltmeter/alertgeneration/internal/cache"
)

func TestAlertPipeline15StepsAndLifecycle(t *testing.T) {
	v := cache.NewValkeyClient()
	proc := NewProcessor(v)
	ctx := context.Background()

	// 1. High risk event -> generates alert
	res1 := proc.ProcessRiskEvent(ctx, RiskAssessmentInput{
		EventType:         "RISK_ASSESSMENT_DECISION",
		DeviceID:          "TEST-DEV-99",
		RiskScore:         75.0,
		Severity:          "High",
		Decision:          "ALERT_DISPATCH",
		RecommendedAction: "Inspect dam crest.",
		Impact:            map[string]any{"siteId": "SITE-TEHRI-MAIN"},
	})
	if !res1.Accepted || !res1.PublishAlert || res1.Alert == nil {
		t.Fatalf("expected alert to be generated")
	}
	if len(res1.Steps) != 15 {
		t.Fatalf("expected 15 steps, got %d", len(res1.Steps))
	}
	if res1.Alert.Priority != "P2" || res1.Alert.State != "OPEN" {
		t.Errorf("unexpected priority/state: %s / %s", res1.Alert.Priority, res1.Alert.State)
	}

	// 2. Acknowledge
	ackSt, ok := proc.Acknowledge(ctx, "TEST-DEV-99", "engineer1")
	if !ok || ackSt.State != "ACKNOWLEDGED" {
		t.Errorf("expected ACKNOWLEDGED state")
	}

	// 3. Recovery -> Normal resolves alert
	res2 := proc.ProcessRiskEvent(ctx, RiskAssessmentInput{
		EventType: "RISK_ASSESSMENT_DECISION",
		DeviceID:  "TEST-DEV-99",
		RiskScore: 10.0,
		Severity:  "Normal",
		Decision:  "NONE",
	})
	if !res2.PublishAlert || res2.Alert == nil || res2.Alert.State != "RESOLVED" {
		t.Errorf("expected RESOLVED alert on recovery")
	}
	if len(res2.Steps) != 15 {
		t.Fatalf("expected 15 steps on recovery, got %d", len(res2.Steps))
	}
}

