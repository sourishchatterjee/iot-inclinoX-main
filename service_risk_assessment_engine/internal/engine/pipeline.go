package engine

import (
	"context"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"tiltmeter/riskassessment/internal/cache"
)

type StepTrace struct {
	Step   int            `json:"step"`
	Name   string         `json:"name"`
	Status string         `json:"status"`
	Detail map[string]any `json:"detail,omitempty"`
}

type RiskEvent struct {
	EventType         string         `json:"eventType"`
	DeviceID          string         `json:"deviceId"`
	Timestamp         string         `json:"timestamp"`
	EvaluatedAt       string         `json:"evaluatedAt"`
	RiskScore         float64        `json:"riskScore"`
	Severity          string         `json:"severity"` // Normal, Low, Moderate, High, Critical
	Confidence        float64        `json:"confidence"`
	Probability       float64        `json:"probability"`
	Decision          string         `json:"decision"` // NONE, MONITOR, ALERT_DISPATCH, ESCALATE
	RecommendedAction string         `json:"recommendedAction"`
	Evidence          []string       `json:"evidence"`
	Impact            map[string]any `json:"impact"`
	Forecast          map[string]any `json:"forecast"`
	Steps             []StepTrace    `json:"steps"`
}

type Evaluator struct {
	valkey *cache.ValkeyClient
}

func NewEvaluator(v *cache.ValkeyClient) *Evaluator {
	return &Evaluator{valkey: v}
}

func toFloat(v any) (float64, bool) {
	switch val := v.(type) {
	case float64:
		if math.IsNaN(val) || math.IsInf(val, 0) {
			return 0, false
		}
		return val, true
	case int:
		return float64(val), true
	case int64:
		return float64(val), true
	default:
		return 0, false
	}
}

func nestedMap(m map[string]any, key string) map[string]any {
	if m == nil {
		return nil
	}
	if sub, ok := m[key].(map[string]any); ok {
		return sub
	}
	return nil
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}

func round4(v float64) float64 {
	return math.Round(v*10000) / 10000
}

// Evaluate runs the 18-step Risk Assessment Engine on normalized telemetry.
func (e *Evaluator) Evaluate(ctx context.Context, payload map[string]any) RiskEvent {
	now := time.Now().UTC()
	nowISO := now.Format(time.RFC3339Nano)
	deviceID, _ := payload["deviceId"].(string)
	if deviceID == "" {
		deviceID = "UNKNOWN"
	}
	tsISO, _ := payload["timestamp"].(string)
	if tsISO == "" {
		tsISO = nowISO
	}
	tsMs := now.UnixMilli()
	if parsed, err := time.Parse(time.RFC3339Nano, tsISO); err == nil {
		tsMs = parsed.UnixMilli()
	}

	norm := nestedMap(payload, "normalized")
	devMeta := e.valkey.GetDeviceMetadata(ctx, deviceID)
	enrichment := nestedMap(norm, "enrichment")

	resTilt, _ := toFloat(payload["resultantTilt"])
	if resTilt == 0 {
		xt, _ := toFloat(payload["xTilt"])
		yt, _ := toFloat(payload["yTilt"])
		resTilt = math.Hypot(xt, yt)
	}
	totalDisp, _ := toFloat(payload["totalDisplacement"])
	tempC, hasTemp := toFloat(payload["temperature"])

	steps := make([]StepTrace, 0, 18)
	evidence := make([]string, 0, 10)

	// 01 · Data quality assessment
	qualityScore := 100.0
	if qs, ok := toFloat(norm["qualityScore"]); ok {
		qualityScore = qs
	}
	ageSec := math.Abs(float64(now.UnixMilli()-tsMs)) / 1000.0
	fresh := ageSec <= 3600
	reliability := math.Max(0.2, math.Min(1.0, qualityScore/100.0))
	if !fresh {
		reliability *= 0.85
	}
	steps = append(steps, StepTrace{
		Step: 1, Name: "Data quality assessment", Status: "ok",
		Detail: map[string]any{"qualityScore": qualityScore, "fresh": fresh, "reliability": round2(reliability)},
	})

	// 02 · Signal filtering
	filteredTilt := resTilt
	if tsMap := nestedMap(norm, "timeSeriesMethods"); tsMap != nil {
		if rtTS := nestedMap(tsMap, "resultantTilt"); rtTS != nil {
			if emaVal, ok := toFloat(rtTS["ema"]); ok && emaVal > 0 {
				filteredTilt = emaVal
			}
		}
	}
	steps = append(steps, StepTrace{
		Step: 2, Name: "Signal filtering", Status: "ok",
		Detail: map[string]any{"rawTilt": round4(resTilt), "filteredTilt": round4(filteredTilt)},
	})

	// Push & fetch historical context from Valkey
	hist := e.valkey.PushAndGetHistory(ctx, deviceID, cache.HistoryPoint{
		TimestampMs: tsMs, ResultantTilt: resTilt, TotalDisplacement: totalDisp, Temperature: tempC,
	}, 60)
	sort.Slice(hist, func(i, j int) bool { return hist[i].TimestampMs < hist[j].TimestampMs })

	// 03 · Baseline analysis
	baselineTilt := hist[0].ResultantTilt
	if len(hist) >= 3 {
		baselineTilt = (hist[0].ResultantTilt + hist[1].ResultantTilt + hist[2].ResultantTilt) / 3.0
	}
	baselineDev := math.Abs(resTilt - baselineTilt)
	steps = append(steps, StepTrace{
		Step: 3, Name: "Baseline analysis", Status: "ok",
		Detail: map[string]any{"baselineTilt": round4(baselineTilt), "deviation": round4(baselineDev)},
	})

	// 04 · Statistical analysis
	var sum, sumSq float64
	for _, h := range hist {
		sum += h.ResultantTilt
	}
	mean := sum / float64(len(hist))
	for _, h := range hist {
		d := h.ResultantTilt - mean
		sumSq += d * d
	}
	variance := sumSq / float64(len(hist))
	stdDev := math.Sqrt(variance)
	zScore := 0.0
	if stdDev > 1e-6 {
		zScore = (resTilt - mean) / stdDev
	}
	steps = append(steps, StepTrace{
		Step: 4, Name: "Statistical analysis", Status: "ok",
		Detail: map[string]any{"mean": round4(mean), "variance": round4(variance), "stdDev": round4(stdDev), "zScore": round2(zScore)},
	})

	// 05 · Rate-of-change analysis
	velocity := 0.0
	accel := 0.0
	pctChange := 0.0
	if len(hist) >= 2 {
		prev := hist[len(hist)-2]
		dtSec := math.Max(1.0, float64(tsMs-prev.TimestampMs)/1000.0)
		velocity = (resTilt - prev.ResultantTilt) / dtSec
		if math.Abs(prev.ResultantTilt) > 1e-6 {
			pctChange = ((resTilt - prev.ResultantTilt) / math.Abs(prev.ResultantTilt)) * 100.0
		}
		if len(hist) >= 3 {
			p2 := hist[len(hist)-3]
			dt2 := math.Max(1.0, float64(prev.TimestampMs-p2.TimestampMs)/1000.0)
			vPrev := (prev.ResultantTilt - p2.ResultantTilt) / dt2
			accel = (velocity - vPrev) / dtSec
		}
	}
	steps = append(steps, StepTrace{
		Step: 5, Name: "Rate-of-change analysis", Status: "ok",
		Detail: map[string]any{"velocityDegPerSec": round4(velocity), "accel": round4(accel), "pctChange": round2(pctChange)},
	})

	// 06 · Trend analysis
	slope := 0.0
	if len(hist) >= 2 {
		t0 := float64(hist[0].TimestampMs)
		var stT, stY, stTT, stTY float64
		for i, h := range hist {
			t := float64(h.TimestampMs) - t0
			if t == 0 && i > 0 {
				t = float64(i)
			}
			stT += t
			stY += h.ResultantTilt
			stTT += t * t
			stTY += t * h.ResultantTilt
		}
		fn := float64(len(hist))
		den := fn*stTT - stT*stT
		if math.Abs(den) > 1e-9 {
			slope = (fn*stTY - stT*stY) / den
		}
	}
	trendDir := "stable"
	if slope > 1e-6 {
		trendDir = "increasing"
	} else if slope < -1e-6 {
		trendDir = "decreasing"
	}
	steps = append(steps, StepTrace{
		Step: 6, Name: "Trend analysis", Status: "ok",
		Detail: map[string]any{"direction": trendDir, "slope": slope},
	})

	// 07 · Anomaly detection
	outlierFlags := 0
	outlierMap := nestedMap(norm, "outlierAnalysis")
	if metricOut := nestedMap(outlierMap, "resultantTilt"); metricOut != nil {
		for _, v := range metricOut {
			if m, ok := v.(map[string]any); ok {
				if flagged, ok2 := m["isOutlier"].(bool); ok2 && flagged {
					outlierFlags++
				}
			}
		}
	}
	anomalyDetected := outlierFlags >= 4 || math.Abs(zScore) >= 3.0
	if anomalyDetected {
		evidence = append(evidence, fmt.Sprintf("Anomaly detected (outlierFlags=%d, zScore=%.2f)", outlierFlags, zScore))
	}
	steps = append(steps, StepTrace{
		Step: 7, Name: "Anomaly detection", Status: boolWord(anomalyDetected, "flagged", "ok"),
		Detail: map[string]any{"anomalyDetected": anomalyDetected, "outlierConsensus": outlierFlags},
	})

	// 08 · Multi-source correlation
	warnTilt, critTilt := 1.5, 3.0
	warnDisp, critDisp := 10.0, 25.0
	threshStatus := "Normal"
	if resTilt >= critTilt || totalDisp >= critDisp {
		threshStatus = "Critical"
		evidence = append(evidence, fmt.Sprintf("Critical threshold breached (tilt=%.3f°, disp=%.2fmm)", resTilt, totalDisp))
	} else if resTilt >= warnTilt || totalDisp >= warnDisp {
		threshStatus = "Warning"
		evidence = append(evidence, fmt.Sprintf("Warning threshold breached (tilt=%.3f°, disp=%.2fmm)", resTilt, totalDisp))
	}
	multiSourceAligned := resTilt >= warnTilt && totalDisp >= warnDisp
	steps = append(steps, StepTrace{
		Step: 8, Name: "Multi-source correlation", Status: "ok",
		Detail: map[string]any{"thresholdStatus": threshStatus, "multiSourceAligned": multiSourceAligned},
	})

	// 09 · Multi-device correlation & 10 · Spatial correlation
	siteID := ""
	if devMeta != nil {
		siteID = devMeta.SiteID
	} else if enrichment != nil {
		siteID, _ = enrichment["siteId"].(string)
	}
	prelimScore := 10.0
	if threshStatus == "Critical" {
		prelimScore = 85.0
	} else if threshStatus == "Warning" {
		prelimScore = 55.0
	} else if anomalyDetected {
		prelimScore = 38.0
	}
	neighborAlerts := e.valkey.RecordSiteAlertState(ctx, siteID, deviceID, prelimScore)
	if neighborAlerts > 0 {
		evidence = append(evidence, fmt.Sprintf("Multi-device/spatial correlation: %d neighbouring device(s) elevated", neighborAlerts))
	}
	steps = append(steps, StepTrace{
		Step: 9, Name: "Multi-device correlation", Status: "ok",
		Detail: map[string]any{"elevatedSiblingDevices": neighborAlerts},
	})
	steps = append(steps, StepTrace{
		Step: 10, Name: "Spatial correlation", Status: "ok",
		Detail: map[string]any{"siteId": siteID, "spatialClusterAlerts": neighborAlerts},
	})

	// 11 · Temporal correlation
	elevatedNow := threshStatus != "Normal" || anomalyDetected
	persistenceCount := e.valkey.UpdatePersistence(ctx, deviceID, elevatedNow)
	steps = append(steps, StepTrace{
		Step: 11, Name: "Temporal correlation", Status: "ok",
		Detail: map[string]any{"persistenceCount": persistenceCount},
	})

	// 12 · Cross-parameter correlation (tilt vs displacement vs temperature)
	crossCorr := 0.0
	if resTilt > 0 && totalDisp > 0 {
		crossCorr = round4(math.Min(1.0, (resTilt/critTilt+totalDisp/critDisp)/2.0))
	}
	steps = append(steps, StepTrace{
		Step: 12, Name: "Cross-parameter correlation", Status: "ok",
		Detail: map[string]any{"tiltDispIndex": crossCorr, "hasTemp": hasTemp},
	})

	// 13 · Pattern recognition (drift / spike / oscillation)
	pattern := "steady"
	if anomalyDetected && math.Abs(velocity) > 0.05 {
		pattern = "sudden_spike"
	} else if persistenceCount >= 3 && trendDir == "increasing" {
		pattern = "progressive_creep"
		evidence = append(evidence, fmt.Sprintf("Pattern detected: progressive_creep (%d consecutive steps)", persistenceCount))
	}
	steps = append(steps, StepTrace{
		Step: 13, Name: "Pattern recognition", Status: "ok",
		Detail: map[string]any{"pattern": pattern},
	})

	// 14 · AI/ML prediction (linear + velocity horizon projection)
	predicted1h := resTilt + slope*3600_000.0
	forecastBreach := predicted1h >= warnTilt
	if forecastBreach && threshStatus == "Normal" {
		evidence = append(evidence, fmt.Sprintf("AI/ML 1h forecast %.3f° approaches warning limit %.2f°", predicted1h, warnTilt))
	}
	steps = append(steps, StepTrace{
		Step: 14, Name: "AI/ML prediction", Status: boolWord(forecastBreach, "warning", "ok"),
		Detail: map[string]any{"predicted1hTilt": round4(predicted1h), "forecastBreach": forecastBreach},
	})

	// 15 · Risk probability calculation
	prob := 0.05
	if threshStatus == "Critical" {
		prob += 0.65
	} else if threshStatus == "Warning" {
		prob += 0.40
	}
	if anomalyDetected {
		prob += 0.20
	}
	if persistenceCount >= 2 {
		prob += math.Min(0.20, float64(persistenceCount)*0.05)
	}
	if forecastBreach {
		prob += 0.10
	}
	prob = math.Min(0.99, prob)
	confidence := math.Min(0.99, 0.5*reliability+0.5*math.Min(1.0, float64(len(hist))/10.0))
	steps = append(steps, StepTrace{
		Step: 15, Name: "Risk probability calculation", Status: "ok",
		Detail: map[string]any{"probability": round2(prob), "confidence": round2(confidence)},
	})

	// 16 · Risk scoring
	sevWeight := 10.0
	switch threshStatus {
	case "Critical":
		sevWeight = 95.0
	case "Warning":
		sevWeight = 65.0
	default:
		if anomalyDetected || forecastBreach {
			sevWeight = 40.0
		}
	}
	riskScore := round2(math.Min(100.0, sevWeight*(0.55+0.45*prob)*(0.7+0.3*confidence)+float64(neighborAlerts)*4.0))
	steps = append(steps, StepTrace{
		Step: 16, Name: "Risk scoring", Status: "ok",
		Detail: map[string]any{"riskScore": riskScore},
	})

	// 17 · Risk classification
	riskClass := "Normal"
	switch {
	case riskScore >= 80:
		riskClass = "Critical"
	case riskScore >= 60:
		riskClass = "High"
	case riskScore >= 40:
		riskClass = "Moderate"
	case riskScore >= 20:
		riskClass = "Low"
	}
	steps = append(steps, StepTrace{
		Step: 17, Name: "Risk classification", Status: riskClass,
		Detail: map[string]any{"classification": riskClass},
	})

	// 18 · Risk decision
	decision := "NONE"
	action := "Continue routine telemetry monitoring."
	switch strings.ToLower(riskClass) {
	case "critical":
		decision = "ESCALATE"
		action = "Immediate structural safety inspection and emergency alert escalation required."
	case "high":
		decision = "ALERT_DISPATCH"
		action = "Dispatch high-priority alert to site engineers and increase sampling frequency."
	case "moderate":
		decision = "MONITOR"
		action = "Monitor trend closely; schedule preventive geotechnical verification."
	case "low":
		decision = "MONITOR"
		action = "Log minor deviation and keep under automated observation."
	}
	steps = append(steps, StepTrace{
		Step: 18, Name: "Risk decision", Status: decision,
		Detail: map[string]any{"decision": decision, "persistenceCount": persistenceCount},
	})

	impact := map[string]any{
		"deviceId":          deviceID,
		"siteId":            siteID,
		"elevatedNeighbors": neighborAlerts,
	}
	if devMeta != nil {
		impact["name"] = devMeta.Name
		impact["projectId"] = devMeta.ProjectID
		impact["structureId"] = devMeta.StructureID
		impact["latitude"] = devMeta.Latitude
		impact["longitude"] = devMeta.Longitude
	} else if enrichment != nil {
		for k, v := range enrichment {
			impact[k] = v
		}
	}

	return RiskEvent{
		EventType:         "RISK_ASSESSMENT_DECISION",
		DeviceID:          deviceID,
		Timestamp:         tsISO,
		EvaluatedAt:       nowISO,
		RiskScore:         riskScore,
		Severity:          riskClass,
		Confidence:        round2(confidence),
		Probability:       round2(prob),
		Decision:          decision,
		RecommendedAction: action,
		Evidence:          evidence,
		Impact:            impact,
		Forecast: map[string]any{
			"predicted1hTilt": round4(predicted1h),
			"trendDirection":  trendDir,
			"pattern":         pattern,
		},
		Steps: steps,
	}
}

func boolWord(cond bool, t, f string) string {
	if cond {
		return t
	}
	return f
}
