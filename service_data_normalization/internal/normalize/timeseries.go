package normalize

import (
	"math"
	"sort"
)

// TSPoint represents a single timestamped telemetry observation.
type TSPoint struct {
	TimestampMs int64
	Value       float64
}

// TSOptions configures time-series normalization hyperparameters.
type TSOptions struct {
	WindowSize    int
	SeasonPeriod  int
	BucketMs      int64
	BaselineValue *float64
	EventAnchor   *float64
}

// DefaultTSOptions returns standard defaults for time-series normalization.
func DefaultTSOptions() TSOptions {
	return TSOptions{
		WindowSize:   10,
		SeasonPeriod: 6,
		BucketMs:     60_000, // 1 minute
	}
}

// TimeSeriesMethodNames returns the canonical keys for all 20 time-series normalization methods.
func TimeSeriesMethodNames() []string {
	return []string{
		"movingAverage",
		"sma",
		"ema",
		"wma",
		"rollingZScore",
		"rollingMinMax",
		"rollingMedian",
		"seasonal",
		"trend",
		"baseline",
		"firstOrderDiff",
		"secondOrderDiff",
		"detrending",
		"deseasonalization",
		"decomposition",
		"resampling",
		"timeBucketAggregation",
		"temporalAlignment",
		"timeWeighted",
		"eventBased",
	}
}

// ComputeTimeSeriesAll computes all 20 time-series normalization methods for curr over window.
func ComputeTimeSeriesAll(curr TSPoint, window []TSPoint, opts TSOptions) map[string]float64 {
	if opts.WindowSize <= 0 {
		opts.WindowSize = 10
	}
	if opts.SeasonPeriod <= 1 {
		opts.SeasonPeriod = 6
	}
	if opts.BucketMs <= 0 {
		opts.BucketMs = 60_000
	}

	pts := make([]TSPoint, 0, len(window)+1)
	pts = append(pts, window...)
	if len(pts) == 0 {
		pts = append(pts, curr)
	}
	sort.Slice(pts, func(i, j int) bool {
		return pts[i].TimestampMs < pts[j].TimestampMs
	})

	n := len(pts)
	x := curr.Value

	// Sub-window of last k points
	k := opts.WindowSize
	if k > n {
		k = n
	}
	sub := pts[n-k:]
	subVals := make([]float64, k)
	sumK := 0.0
	for i, p := range sub {
		subVals[i] = p.Value
		sumK += p.Value
	}

	// 1 & 2. Moving Average & Simple Moving Average (SMA)
	sma := sumK / float64(k)
	movingAvg := sma

	// 3. Exponential Moving Average (EMA)
	alpha := 2.0 / float64(k+1)
	ema := sub[0].Value
	for i := 1; i < k; i++ {
		ema = alpha*sub[i].Value + (1.0-alpha)*ema
	}

	// 4. Weighted Moving Average (WMA)
	wSum := 0.0
	wDenom := 0.0
	for i, p := range sub {
		w := float64(i + 1)
		wSum += w * p.Value
		wDenom += w
	}
	wma := x
	if wDenom > 0 {
		wma = wSum / wDenom
	}

	// 5, 6, 7. Rolling Z-Score, Rolling Min-Max Scaling, Rolling Median Normalization
	subStats := ComputeStats(subVals)
	rollingZ := 0.0
	if subStats.PopStd > 0 {
		rollingZ = (x - subStats.Mean) / subStats.PopStd
	}
	rollingMinMax := 0.0
	if subStats.Max != subStats.Min {
		rollingMinMax = (x - subStats.Min) / (subStats.Max - subStats.Min)
	}
	rollingMedian := 0.0
	if subStats.MAD > 0 {
		rollingMedian = (x - subStats.Median) / subStats.MAD
	}

	// 9. Trend Normalization (OLS linear trend over full window)
	trendVal := x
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
			if tCurr == 0 && n > 1 {
				tCurr = float64(n - 1)
			}
			trendVal = intercept + slope*tCurr
		} else {
			trendVal = sumY / fn
		}
	}

	// 8, 13, 14, 15. Seasonal, Detrending, Deseasonalization, Decomposition (additive: Y = T + S + R)
	detrended := x - trendVal
	period := opts.SeasonPeriod
	if period > n {
		period = n
	}
	seasonalComp := 0.0
	if period >= 2 {
		targetSlot := (n - 1) % period
		var slotSum float64
		var slotCount int
		for i, p := range pts {
			if i%period == targetSlot {
				slotSum += (p.Value - trendVal)
				slotCount++
			}
		}
		if slotCount > 0 {
			seasonalComp = slotSum / float64(slotCount)
		}
	}
	seasonalNorm := seasonalComp
	deseasonalized := x - seasonalComp
	decompositionResidual := x - trendVal - seasonalComp

	// 10. Baseline Normalization (deviation from initial baseline points or explicit baseline)
	baselineRef := pts[0].Value
	if opts.BaselineValue != nil {
		baselineRef = *opts.BaselineValue
	} else if n >= 3 {
		baselineRef = (pts[0].Value + pts[1].Value + pts[2].Value) / 3.0
	}
	baselineNorm := x - baselineRef

	// 11 & 12. First-Order & Second-Order Differencing
	firstDiff := 0.0
	if n >= 2 {
		firstDiff = pts[n-1].Value - pts[n-2].Value
	}
	secondDiff := 0.0
	if n >= 3 {
		secondDiff = pts[n-1].Value - 2.0*pts[n-2].Value + pts[n-3].Value
	}

	// 16, 17, 18. Resampling, Time-Bucket Aggregation, Temporal Alignment
	currBucket := (curr.TimestampMs / opts.BucketMs) * opts.BucketMs
	var bucketSum float64
	var bucketCount int
	for _, p := range pts {
		if (p.TimestampMs/opts.BucketMs)*opts.BucketMs == currBucket {
			bucketSum += p.Value
			bucketCount++
		}
	}
	timeBucketAgg := x
	if bucketCount > 0 {
		timeBucketAgg = bucketSum / float64(bucketCount)
	}

	// Temporal alignment & resampling via linear interpolation onto currBucket
	alignedVal := x
	if n >= 2 {
		var prevPt, nextPt *TSPoint
		for i := range pts {
			if pts[i].TimestampMs <= currBucket {
				prevPt = &pts[i]
			} else if nextPt == nil {
				nextPt = &pts[i]
			}
		}
		if prevPt != nil && nextPt != nil && nextPt.TimestampMs > prevPt.TimestampMs {
			ratio := float64(currBucket-prevPt.TimestampMs) / float64(nextPt.TimestampMs-prevPt.TimestampMs)
			alignedVal = prevPt.Value + ratio*(nextPt.Value-prevPt.Value)
		} else if prevPt != nil {
			alignedVal = prevPt.Value
		}
	}
	resampling := alignedVal

	// 19. Time-Weighted Normalization (time-duration weighted average)
	timeWeighted := x
	if n >= 2 {
		var twSum, twDur float64
		for i := 1; i < n; i++ {
			dt := float64(pts[i].TimestampMs - pts[i-1].TimestampMs)
			if dt <= 0 {
				dt = 1.0
			}
			midVal := 0.5 * (pts[i].Value + pts[i-1].Value)
			twSum += dt * midVal
			twDur += dt
		}
		if twDur > 0 {
			timeWeighted = twSum / twDur
		}
	}

	// 20. Event-Based Normalization (relative deviation from event anchor or window peak)
	eventAnchor := subStats.Median
	if opts.EventAnchor != nil {
		eventAnchor = *opts.EventAnchor
	}
	eventDenom := math.Abs(eventAnchor)
	if eventDenom < 1e-6 {
		eventDenom = 1.0
	}
	eventBased := (x - eventAnchor) / eventDenom

	return map[string]float64{
		"movingAverage":         round6(movingAvg),
		"sma":                   round6(sma),
		"ema":                   round6(ema),
		"wma":                   round6(wma),
		"rollingZScore":         round6(rollingZ),
		"rollingMinMax":         round6(rollingMinMax),
		"rollingMedian":         round6(rollingMedian),
		"seasonal":              round6(seasonalNorm),
		"trend":                 round6(trendVal),
		"baseline":              round6(baselineNorm),
		"firstOrderDiff":        round6(firstDiff),
		"secondOrderDiff":       round6(secondDiff),
		"detrending":            round6(detrended),
		"deseasonalization":     round6(deseasonalized),
		"decomposition":         round6(decompositionResidual),
		"resampling":            round6(resampling),
		"timeBucketAggregation": round6(timeBucketAgg),
		"temporalAlignment":     round6(alignedVal),
		"timeWeighted":          round6(timeWeighted),
		"eventBased":            round6(eventBased),
	}
}

