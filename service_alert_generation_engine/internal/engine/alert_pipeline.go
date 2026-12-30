package engine

import (
	"context"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"tiltmeter/alertgeneration/internal/cache"
)

type StepTrace struct {
	Step   int            `json:"step"`
	Name   string         `json:"name"`
	Status string         `json:"status"`
	Detail map[string]any `json:"detail,omitempty"`
}

type RiskAssessmentInput struct {
	EventType         string         `json:"eventType"`
	DeviceID          string         `json:"deviceId"`
	Timestamp         string         `json:"timestamp"`
	EvaluatedAt       string         `json:"evaluatedAt"`
	RiskScore         float64        `json:"riskScore"`
	Severity          string         `json:"severity"`
	Confidence        float64        `json:"confidence"`
	Probability       float64        `json:"probability"`
	Decision          string         `json:"decision"`
	RecommendedAction string         `json:"recommendedAction"`
	Evidence          []string       `json:"evidence"`
	Impact            map[string]any `json:"impact"`
}

type AlertEvent struct {
	AlertID           string             `json:"alertId"`
	EventType         string             `json:"eventType"`
	DeviceID          string             `json:"deviceId"`
	GroupKey          string             `json:"groupKey"`
	GroupSize         int                `json:"groupSize"`
	Severity          string             `json:"severity"`
	Priority          string             `json:"priority"` // P1..P4
	State             string             `json:"state"`    // OPEN, ACKNOWLEDGED, ESCALATED, RESOLVED
	RiskScore         float64            `json:"riskScore"`
	Title             string             `json:"title"`
	Message           string             `json:"message"`
	RecommendedAction string             `json:"recommendedAction"`
	Evidence          []string           `json:"evidence"`
	Escalated         bool               `json:"escalated"`
	Deduplicated      bool               `json:"deduplicated"`
	AcknowledgedBy    string             `json:"acknowledgedBy,omitempty"`
	AcknowledgedAt    string             `json:"acknowledgedAt,omitempty"`
	Timestamp         string             `json:"timestamp"`
	AuditHistory      []cache.AuditEntry `json:"auditHistory"`
	Steps             []StepTrace        `json:"steps"`
}

type NotificationPayload struct {
	AlertID   string `json:"alertId"`
	DeviceID  string `json:"deviceId"`
	Severity  string `json:"severity"`
	Priority  string `json:"priority"`
	State     string `json:"state"`
	Title     string `json:"title"`
	Message   string `json:"message"`
	Channels  []string `json:"channels"`
	Timestamp string `json:"timestamp"`
}

type ProcessResult struct {
	Accepted            bool                 `json:"accepted"`
	PublishAlert        bool                 `json:"publishAlert"`
	PublishNotification bool                 `json:"publishNotification"`
	Alert               *AlertEvent          `json:"alert,omitempty"`
	Notification        *NotificationPayload `json:"notification,omitempty"`
	Steps               []StepTrace          `json:"steps"`
}

type Processor struct {
	valkey   *cache.ValkeyClient
	dedupSec int
}

func NewProcessor(v *cache.ValkeyClient) *Processor {
	dedup := 60
	if raw := strings.TrimSpace(os.Getenv("ALERT_DEDUP_SECONDS")); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 {
			dedup = n
		}
	}
	return &Processor{valkey: v, dedupSec: dedup}
}

// ProcessRiskEvent runs the 15-step Alert Generation Engine strictly on assessed risk results.
func (p *Processor) ProcessRiskEvent(ctx context.Context, risk RiskAssessmentInput) ProcessResult {
	nowISO := time.Now().UTC().Format(time.RFC3339Nano)
	steps := make([]StepTrace, 0, 15)

	// 01 · Risk event verification (only accepts assessed risk results)
	verified := risk.DeviceID != "" &&
		(risk.EventType == "" || risk.EventType == "RISK_ASSESSMENT_DECISION") &&
		risk.Severity != ""
	steps = append(steps, StepTrace{
		Step: 1, Name: "Risk event verification", Status: boolWord(verified, "ok", "rejected"),
		Detail: map[string]any{"deviceId": risk.DeviceID, "eventType": risk.EventType, "riskScore": risk.RiskScore},
	})
	if !verified {
		return ProcessResult{Accepted: false, Steps: steps}
	}

	sev := normalizeSeverity(risk.Severity)
	isNormal := sev == "Normal" || strings.EqualFold(risk.Decision, "NONE")
	active, hasActive := p.valkey.GetActiveAlert(ctx, risk.DeviceID)

	// 02 · Alert rule evaluation
	ruleTriggered := !isNormal && risk.RiskScore >= 20.0
	steps = append(steps, StepTrace{
		Step: 2, Name: "Alert rule evaluation", Status: boolWord(ruleTriggered, "triggered", "clear"),
		Detail: map[string]any{"decision": risk.Decision, "riskScore": risk.RiskScore},
	})

	// 03 · Alert condition validation
	conditionValid := ruleTriggered || hasActive
	steps = append(steps, StepTrace{
		Step: 3, Name: "Alert condition validation", Status: boolWord(conditionValid, "valid", "no_action"),
		Detail: map[string]any{"hasActiveAlert": hasActive, "isNormal": isNormal},
	})

	// 04 · Alert deduplication
	deduped := false
	if ruleTriggered {
		deduped = p.valkey.CheckAndSetDedup(ctx, risk.DeviceID, sev, p.dedupSec)
	}
	steps = append(steps, StepTrace{
		Step: 4, Name: "Alert deduplication", Status: boolWord(deduped, "suppressed", "unique"),
		Detail: map[string]any{"deduplicated": deduped, "windowSec": p.dedupSec},
	})

	// 05 · Alert grouping
	siteID, _ := risk.Impact["siteId"].(string)
	groupKey := siteID
	if groupKey == "" {
		groupKey = risk.DeviceID
	}
	groupSize := 1
	if ruleTriggered {
		groupSize = p.valkey.AddToGroup(ctx, groupKey, risk.DeviceID)
	}
	steps = append(steps, StepTrace{
		Step: 5, Name: "Alert grouping", Status: "ok",
		Detail: map[string]any{"groupKey": groupKey, "groupSize": groupSize},
	})

	// 06 · Severity assignment
	steps = append(steps, StepTrace{
		Step: 6, Name: "Severity assignment", Status: sev,
		Detail: map[string]any{"severity": sev},
	})

	// 07 · Priority assignment
	priority := assignPriority(sev)
	steps = append(steps, StepTrace{
		Step: 7, Name: "Priority assignment", Status: priority,
		Detail: map[string]any{"priority": priority},
	})

	// Handle Recovery & Resolution if device returned to Normal while an active alert existed
	if isNormal && hasActive {
		alertID := active.AlertID
		steps = append(steps,
			StepTrace{Step: 8, Name: "Alert generation", Status: "skipped_recovery"},
			StepTrace{Step: 9, Name: "Alert state management", Status: "RESOLVED"},
			StepTrace{Step: 10, Name: "Alert escalation", Status: "none"},
			StepTrace{Step: 11, Name: "Notification dispatch", Status: "recovery_notice"},
			StepTrace{Step: 12, Name: "Acknowledgement tracking", Status: active.State, Detail: map[string]any{"acknowledgedBy": active.AcknowledgedBy}},
			StepTrace{Step: 13, Name: "Recovery detection", Status: "recovered", Detail: map[string]any{"riskScore": risk.RiskScore}},
			StepTrace{Step: 14, Name: "Alert resolution", Status: "RESOLVED", Detail: map[string]any{"alertId": alertID}},
		)
		p.valkey.DeleteActiveAlert(ctx, risk.DeviceID)
		p.valkey.AppendAudit(ctx, risk.DeviceID, cache.AuditEntry{
			Timestamp: nowISO,
			Action:    "ALERT_RESOLVED",
			State:     "RESOLVED",
			Detail:    fmt.Sprintf("Recovered to Normal (riskScore=%.2f)", risk.RiskScore),
		})
		audit := p.valkey.GetAudit(ctx, risk.DeviceID)
		steps = append(steps, StepTrace{Step: 15, Name: "Audit history", Status: "ok", Detail: map[string]any{"entries": len(audit)}})

		ev := &AlertEvent{
			AlertID:           alertID,
			EventType:         "ALERT_RESOLVED",
			DeviceID:          risk.DeviceID,
			GroupKey:          active.GroupKey,
			GroupSize:         1,
			Severity:          "Normal",
			Priority:          "P4",
			State:             "RESOLVED",
			RiskScore:         risk.RiskScore,
			Title:             fmt.Sprintf("[%s] Alert Resolved", risk.DeviceID),
			Message:           fmt.Sprintf("Device %s recovered to Normal (riskScore=%.2f).", risk.DeviceID, risk.RiskScore),
			RecommendedAction: "No further action required.",
			Evidence:          risk.Evidence,
			Timestamp:         nowISO,
			AuditHistory:      audit,
			Steps:             steps,
		}
		note := &NotificationPayload{
			AlertID: alertID, DeviceID: risk.DeviceID, Severity: "Normal", Priority: "P4",
			State: "RESOLVED", Title: ev.Title, Message: ev.Message,
			Channels: []string{"nats", "dashboard"}, Timestamp: nowISO,
		}
		return ProcessResult{
			Accepted: true, PublishAlert: true, PublishNotification: true,
			Alert: ev, Notification: note, Steps: steps,
		}
	}

	if !ruleTriggered {
		steps = append(steps,
			StepTrace{Step: 8, Name: "Alert generation", Status: "none"},
			StepTrace{Step: 9, Name: "Alert state management", Status: "NORMAL"},
			StepTrace{Step: 10, Name: "Alert escalation", Status: "none"},
			StepTrace{Step: 11, Name: "Notification dispatch", Status: "none"},
			StepTrace{Step: 12, Name: "Acknowledgement tracking", Status: "none"},
			StepTrace{Step: 13, Name: "Recovery detection", Status: "normal"},
			StepTrace{Step: 14, Name: "Alert resolution", Status: "none"},
			StepTrace{Step: 15, Name: "Audit history", Status: "ok"},
		)
		return ProcessResult{Accepted: true, PublishAlert: false, PublishNotification: false, Steps: steps}
	}

	// 08 · Alert generation & 09 · Alert state management
	alertID := fmt.Sprintf("ALT-%s-%d", risk.DeviceID, time.Now().UnixMilli())
	repeatCount := 1
	state := "OPEN"
	ackBy := ""
	ackAt := ""
	createdAt := nowISO
	if hasActive {
		alertID = active.AlertID
		repeatCount = active.RepeatCount + 1
		state = active.State
		ackBy = active.AcknowledgedBy
		ackAt = active.AcknowledgedAt
		createdAt = active.CreatedAt
	}
	steps = append(steps, StepTrace{
		Step: 8, Name: "Alert generation", Status: "generated",
		Detail: map[string]any{"alertId": alertID, "repeatCount": repeatCount},
	})

	// 10 · Alert escalation
	escalated := sev == "Critical" || repeatCount >= 3 || strings.EqualFold(risk.Decision, "ESCALATE")
	if escalated && state != "ACKNOWLEDGED" {
		state = "ESCALATED"
	}
	steps = append(steps, StepTrace{
		Step: 9, Name: "Alert state management", Status: state,
		Detail: map[string]any{"state": state},
	})
	steps = append(steps, StepTrace{
		Step: 10, Name: "Alert escalation", Status: boolWord(escalated, "ESCALATED", "standard"),
		Detail: map[string]any{"escalated": escalated, "repeatCount": repeatCount},
	})

	p.valkey.SaveActiveAlert(ctx, cache.ActiveAlertState{
		AlertID:        alertID,
		DeviceID:       risk.DeviceID,
		GroupKey:       groupKey,
		Severity:       sev,
		Priority:       priority,
		State:          state,
		RepeatCount:    repeatCount,
		LastRiskScore:  risk.RiskScore,
		AcknowledgedBy: ackBy,
		AcknowledgedAt: ackAt,
		CreatedAt:      createdAt,
		UpdatedAt:      nowISO,
	})

	// 11 · Notification dispatch
	channels := []string{"nats", "dashboard"}
	if sev == "High" || sev == "Critical" || escalated {
		channels = append(channels, "email", "sms")
	}
	shouldNotify := !deduped || escalated
	steps = append(steps, StepTrace{
		Step: 11, Name: "Notification dispatch", Status: boolWord(shouldNotify, "dispatched", "dedup_suppressed"),
		Detail: map[string]any{"channels": channels, "shouldNotify": shouldNotify},
	})

	// 12 · Acknowledgement tracking
	steps = append(steps, StepTrace{
		Step: 12, Name: "Acknowledgement tracking", Status: boolWord(ackBy != "", "acknowledged", "pending"),
		Detail: map[string]any{"acknowledgedBy": ackBy, "acknowledgedAt": ackAt},
	})

	// 13 · Recovery detection & 14 · Alert resolution
	steps = append(steps, StepTrace{Step: 13, Name: "Recovery detection", Status: "active_anomaly"})
	steps = append(steps, StepTrace{Step: 14, Name: "Alert resolution", Status: "unresolved"})

	// 15 · Audit history
	p.valkey.AppendAudit(ctx, risk.DeviceID, cache.AuditEntry{
		Timestamp: nowISO,
		Action:    boolWord(hasActive, "ALERT_UPDATED", "ALERT_CREATED"),
		State:     state,
		Detail:    fmt.Sprintf("Severity=%s Priority=%s RiskScore=%.2f Escalated=%v", sev, priority, risk.RiskScore, escalated),
	})
	audit := p.valkey.GetAudit(ctx, risk.DeviceID)
	steps = append(steps, StepTrace{
		Step: 15, Name: "Audit history", Status: "ok",
		Detail: map[string]any{"entries": len(audit)},
	})

	title := fmt.Sprintf("[%s][%s] %s Risk Detected", priority, sev, risk.DeviceID)
	msg := fmt.Sprintf("Device %s risk score %.2f (%s). %s", risk.DeviceID, risk.RiskScore, sev, risk.RecommendedAction)
	ev := &AlertEvent{
		AlertID:           alertID,
		EventType:         "ALERT_GENERATED",
		DeviceID:          risk.DeviceID,
		GroupKey:          groupKey,
		GroupSize:         groupSize,
		Severity:          sev,
		Priority:          priority,
		State:             state,
		RiskScore:         risk.RiskScore,
		Title:             title,
		Message:           msg,
		RecommendedAction: risk.RecommendedAction,
		Evidence:          risk.Evidence,
		Escalated:         escalated,
		Deduplicated:      deduped,
		AcknowledgedBy:    ackBy,
		AcknowledgedAt:    ackAt,
		Timestamp:         nowISO,
		AuditHistory:      audit,
		Steps:             steps,
	}
	note := &NotificationPayload{
		AlertID: alertID, DeviceID: risk.DeviceID, Severity: sev, Priority: priority,
		State: state, Title: title, Message: msg, Channels: channels, Timestamp: nowISO,
	}

	return ProcessResult{
		Accepted:            true,
		PublishAlert:        !deduped || escalated,
		PublishNotification: shouldNotify,
		Alert:               ev,
		Notification:        note,
		Steps:               steps,
	}
}

func (p *Processor) Acknowledge(ctx context.Context, deviceID, operator string) (*cache.ActiveAlertState, bool) {
	st, ok := p.valkey.GetActiveAlert(ctx, deviceID)
	if !ok {
		return nil, false
	}
	nowISO := time.Now().UTC().Format(time.RFC3339Nano)
	st.State = "ACKNOWLEDGED"
	st.AcknowledgedBy = operator
	st.AcknowledgedAt = nowISO
	st.UpdatedAt = nowISO
	p.valkey.SaveActiveAlert(ctx, *st)
	p.valkey.AppendAudit(ctx, deviceID, cache.AuditEntry{
		Timestamp: nowISO, Action: "ALERT_ACKNOWLEDGED", State: "ACKNOWLEDGED", Detail: "Ack by " + operator,
	})
	return st, true
}

func (p *Processor) Resolve(ctx context.Context, deviceID, operator string) (*cache.ActiveAlertState, bool) {
	st, ok := p.valkey.GetActiveAlert(ctx, deviceID)
	if !ok {
		return nil, false
	}
	nowISO := time.Now().UTC().Format(time.RFC3339Nano)
	st.State = "RESOLVED"
	st.UpdatedAt = nowISO
	p.valkey.DeleteActiveAlert(ctx, deviceID)
	p.valkey.AppendAudit(ctx, deviceID, cache.AuditEntry{
		Timestamp: nowISO, Action: "ALERT_RESOLVED_MANUAL", State: "RESOLVED", Detail: "Resolved by " + operator,
	})
	return st, true
}

func normalizeSeverity(s string) string {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "critical":
		return "Critical"
	case "high":
		return "High"
	case "moderate":
		return "Moderate"
	case "low":
		return "Low"
	default:
		return "Normal"
	}
}

func assignPriority(sev string) string {
	switch sev {
	case "Critical":
		return "P1"
	case "High":
		return "P2"
	case "Moderate":
		return "P3"
	default:
		return "P4"
	}
}

func boolWord(cond bool, t, f string) string {
	if cond {
		return t
	}
	return f
}

