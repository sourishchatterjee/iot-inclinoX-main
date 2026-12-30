package engine

import (
	"context"
	"testing"
)

func TestEvaluate17Steps(t *testing.T) {
	ev := NewEvaluator(nil)

	// 1. Normal telemetry
	normal := ev.Evaluate(context.Background(), map[string]any{
		"deviceId":          "TEHRI-TM-01",
		"resultantTilt":     0.15,
		"totalDisplacement": 1.2,
		"temperature":       22.5,
		"normalized": map[string]any{
			"qualityScore": 100.0,
		},
	})
	if len(normal.Steps) != 18 {
		t.Fatalf("expected 18 steps, got %d", len(normal.Steps))
	}
	if normal.Severity != "Normal" {
		t.Errorf("expected Normal severity, got %s (score=%.2f)", normal.Severity, normal.RiskScore)
	}

	// 2. Critical telemetry
	crit := ev.Evaluate(context.Background(), map[string]any{
		"deviceId":          "TEHRI-TM-01",
		"resultantTilt":     4.2,
		"totalDisplacement": 30.0,
		"temperature":       24.0,
		"normalized": map[string]any{
			"qualityScore": 100.0,
		},
	})
	if crit.Severity != "High" && crit.Severity != "Critical" {
		t.Errorf("expected High/Critical severity, got %s (score=%.2f)", crit.Severity, crit.RiskScore)
	}
	if crit.Decision == "NONE" {
		t.Errorf("expected alert/escalation decision, got NONE")
	}
}

