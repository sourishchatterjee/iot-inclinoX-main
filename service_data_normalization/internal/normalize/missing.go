package normalize

import (
	"math"
	"sort"
)

// MissingAnalysis holds missing-data flag status and imputed estimates across all 15 methods.
type MissingAnalysis struct {
	IsMissing bool               `json:"isMissing"`
	Flag      string             `json:"flag"`
	Methods   map[string]float64 `json:"methods"`
}

// MissingMethodNames returns the canonical keys for all 15 missing-data handling methods.
func MissingMethodNames() []string {
	return []string{
		"forwardFill",
		"backwardFill",
		"linearInterpolation",
		"polynomialInterpolation",
		"splineInterpolation",
		"nearestNeighbor",
		"meanImputation",
		"medianImputation",
		"movingAverageImputation",
		"timeBasedInterpolation",
		"kalmanImputation",
		"knnImputation",
		"miceImputation",
		"modelBasedImputation",
		"missingDataFlagging",
	}
}

func lagrangeEval(pts []TSPoint, targetT float64) float64 {
	n := len(pts)
	if n == 0 {
		return 0
	}
	if n == 1 {
		return pts[0].Value
	}
	t0 := float64(pts[0].TimestampMs)
	xs := make([]float64, n)
	for i, p := range pts {
		dt := (float64(p.TimestampMs) - t0) / 1000.0
		if i > 0 && dt <= xs[i-1] {
			dt = xs[i-1] + 1.0
		}
		xs[i] = dt
	}
	tx := (targetT - t0) / 1000.0
	res := 0.0
	for i := 0; i < n; i++ {
		term := pts[i].Value
		for j := 0; j < n; j++ {
			if i == j {
				continue
			}
			denom := xs[i] - xs[j]
			if math.Abs(denom) < 1e-9 {
				return pts[n-1].Value
			}
			term *= (tx - xs[j]) / denom
		}
		res += term
	}
	return res
}

// ComputeMissingAll evaluates all 15 missing-data handling methods for a target timestamp and window.
func ComputeMissingAll(curr TSPoint, isMissing bool, window []TSPoint, kalmanEstimate float64) MissingAnalysis {
	pts := make([]TSPoint, len(window))
	copy(pts, window)
	sort.Slice(pts, func(i, j int) bool {
		return pts[i].TimestampMs < pts[j].TimestampMs
	})

	n := len(pts)
	flagStr := "present"
	flagNum := 0.0
	if isMissing {
		flagStr = "missing"
		flagNum = 1.0
	}

	if n == 0 {
		v := curr.Value
		if isMissing {
			v = kalmanEstimate
		}
		methods := make(map[string]float64, 15)
		for _, m := range MissingMethodNames() {
			if m == "missingDataFlagging" {
				methods[m] = flagNum
			} else {
				methods[m] = round6(v)
			}
		}
		return MissingAnalysis{IsMissing: isMissing, Flag: flagStr, Methods: methods}
	}

	vals := make([]float64, n)
	for i, p := range pts {
		vals[i] = p.Value
	}
	st := ComputeStats(vals)

	// Locate neighbors around curr.TimestampMs
	var prevPt, nextPt *TSPoint
	nearestPt := pts[n-1]
	minDist := math.Abs(float64(curr.TimestampMs - pts[n-1].TimestampMs))
	for i := range pts {
		d := math.Abs(float64(curr.TimestampMs - pts[i].TimestampMs))
		if d < minDist {
			minDist = d
			nearestPt = pts[i]
		}
		if pts[i].TimestampMs <= curr.TimestampMs {
			prevPt = &pts[i]
		} else if nextPt == nil {
			nextPt = &pts[i]
		}
	}

	// 1. Forward Fill & 2. Backward Fill
	fwdFill := pts[n-1].Value
	if prevPt != nil {
		fwdFill = prevPt.Value
	}
	bwdFill := pts[0].Value
	if nextPt != nil {
		bwdFill = nextPt.Value
	} else if prevPt != nil {
		bwdFill = prevPt.Value
	}

	// 3. Linear Interpolation (or linear extrapolation from last 2 points)
	linearVal := fwdFill
	if prevPt != nil && nextPt != nil && nextPt.TimestampMs > prevPt.TimestampMs {
		ratio := float64(curr.TimestampMs-prevPt.TimestampMs) / float64(nextPt.TimestampMs-prevPt.TimestampMs)
		linearVal = prevPt.Value + ratio*(nextPt.Value-prevPt.Value)
	} else if n >= 2 && pts[n-1].TimestampMs > pts[n-2].TimestampMs {
		dt := float64(pts[n-1].TimestampMs - pts[n-2].TimestampMs)
		slope := (pts[n-1].Value - pts[n-2].Value) / dt
		linearVal = pts[n-1].Value + slope*float64(curr.TimestampMs-pts[n-1].TimestampMs)
	}

	// 4. Polynomial Interpolation (quadratic Lagrange over up to last 3 points)
	polySlice := pts
	if n > 3 {
		polySlice = pts[n-3:]
	}
	polyVal := lagrangeEval(polySlice, float64(curr.TimestampMs))

	// 5. Spline Interpolation (Catmull-Rom / cubic blend over up to last 4 points)
	splineVal := polyVal
	if n >= 4 {
		p0, p1, p2, p3 := pts[n-4], pts[n-3], pts[n-2], pts[n-1]
		u := 0.5
		if p2.TimestampMs > p1.TimestampMs {
			u = clampVal(float64(curr.TimestampMs-p1.TimestampMs)/float64(p2.TimestampMs-p1.TimestampMs), 0.0, 1.0)
		}
		u2 := u * u
		u3 := u2 * u
		splineVal = 0.5 * ((2 * p1.Value) +
			(-p0.Value+p2.Value)*u +
			(2*p0.Value-5*p1.Value+4*p2.Value-p3.Value)*u2 +
			(-p0.Value+3*p1.Value-3*p2.Value+p3.Value)*u3)
	}

	// 6. Nearest Neighbor, 7. Mean, 8. Median, 9. Moving Average (k=5)
	nearestVal := nearestPt.Value
	meanVal := st.Mean
	medianVal := st.Median

	maK := 5
	if maK > n {
		maK = n
	}
	maSum := 0.0
	for i := n - maK; i < n; i++ {
		maSum += pts[i].Value
	}
	maVal := maSum / float64(maK)

	// 10. Time-Based Interpolation (inverse time-distance weighted)
	var tbSum, tbW float64
	for _, p := range pts {
		dtMin := math.Abs(float64(curr.TimestampMs-p.TimestampMs)) / 60000.0
		w := 1.0 / (1.0 + dtMin)
		tbSum += w * p.Value
		tbW += w
	}
	timeBasedVal := meanVal
	if tbW > 0 {
		timeBasedVal = tbSum / tbW
	}

	// 11. Kalman Imputation
	kalmanVal := kalmanEstimate

	// 12. KNN Imputation (k=3 closest in time)
	type distPt struct {
		d float64
		v float64
	}
	dpts := make([]distPt, n)
	for i, p := range pts {
		dpts[i] = distPt{d: math.Abs(float64(curr.TimestampMs - p.TimestampMs)), v: p.Value}
	}
	sort.Slice(dpts, func(i, j int) bool { return dpts[i].d < dpts[j].d })
	knnK := 3
	if knnK > n {
		knnK = n
	}
	knnSum := 0.0
	for i := 0; i < knnK; i++ {
		knnSum += dpts[i].v
	}
	knnVal := knnSum / float64(knnK)

	// 13. MICE Imputation (chained iterative regression combining mean, linear, and AR(1) lag)
	miceVal := meanVal
	if n >= 2 {
		ar := 0.7*fwdFill + 0.3*meanVal
		for iter := 0; iter < 3; iter++ {
			miceVal = 0.5*ar + 0.3*linearVal + 0.2*medianVal
			ar = miceVal
		}
	}

	// 14. Model-Based Imputation (OLS trend model)
	modelVal := meanVal
	if n >= 2 {
		t0 := float64(pts[0].TimestampMs)
		var sumT, sumY, sumTT, sumTY float64
		for i, p := range pts {
			t := float64(p.TimestampMs) - t0
			if t == 0 && i > 0 {
				t = float64(i)
			}
			sumT += t
			sumY += p.Value
			sumTT += t * t
			sumTY += t * p.Value
		}
		fn := float64(n)
		denom := fn*sumTT - sumT*sumT
		if math.Abs(denom) > 1e-12 {
			slope := (fn*sumTY - sumT*sumY) / denom
			intercept := (sumY - slope*sumT) / fn
			tCurr := float64(curr.TimestampMs) - t0
			modelVal = intercept + slope*tCurr
		}
	}

	return MissingAnalysis{
		IsMissing: isMissing,
		Flag:      flagStr,
		Methods: map[string]float64{
			"forwardFill":             round6(fwdFill),
			"backwardFill":            round6(bwdFill),
			"linearInterpolation":     round6(linearVal),
			"polynomialInterpolation": round6(polyVal),
			"splineInterpolation":     round6(splineVal),
			"nearestNeighbor":         round6(nearestVal),
			"meanImputation":          round6(meanVal),
			"medianImputation":        round6(medianVal),
			"movingAverageImputation": round6(maVal),
			"timeBasedInterpolation":  round6(timeBasedVal),
			"kalmanImputation":        round6(kalmanVal),
			"knnImputation":           round6(knnVal),
			"miceImputation":          round6(miceVal),
			"modelBasedImputation":    round6(modelVal),
			"missingDataFlagging":     flagNum,
		},
	}
}

