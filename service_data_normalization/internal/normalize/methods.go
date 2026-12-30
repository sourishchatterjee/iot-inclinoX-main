package normalize

import (
	"math"
	"sort"
	"strconv"
	"strings"
)

// Options configures parameterized normalization/transformation methods.
type Options struct {
	BoxCoxLambda     float64
	YeoJohnsonLambda float64
	PowerExponent    float64
	WinsorLowPct     float64
	WinsorHighPct    float64
}

// DefaultOptions returns standard defaults for parameterized transformations.
func DefaultOptions() Options {
	return Options{
		BoxCoxLambda:     0.5,
		YeoJohnsonLambda: 0.5,
		PowerExponent:    0.5,
		WinsorLowPct:     5.0,
		WinsorHighPct:    95.0,
	}
}

// MethodNames returns the canonical keys for all 20 supported normalization methods.
func MethodNames() []string {
	return []string{
		"minMax",
		"zScore",
		"standardScore",
		"mean",
		"maxAbs",
		"decimalScaling",
		"robust",
		"median",
		"quantile",
		"rank",
		"percentile",
		"l1",
		"l2",
		"log",
		"log1p",
		"boxCox",
		"yeoJohnson",
		"power",
		"gaussian",
		"winsorization",
	}
}

// Stats holds summary statistics computed over a sliding window of observations.
type Stats struct {
	Sorted     []float64
	N          int
	Min        float64
	Max        float64
	Mean       float64
	PopStd     float64
	SampleStd  float64
	Median     float64
	Q1         float64
	Q3         float64
	IQR        float64
	MAD        float64
	MaxAbs     float64
	L1Norm     float64
	L2Norm     float64
	DecimalDiv float64
}

func round6(v float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return 0
	}
	return math.Round(v*1e6) / 1e6
}

func quantileSorted(sorted []float64, q float64) float64 {
	n := len(sorted)
	if n == 0 {
		return 0
	}
	if n == 1 {
		return sorted[0]
	}
	pos := q * float64(n-1)
	lo := int(math.Floor(pos))
	hi := int(math.Ceil(pos))
	if lo == hi {
		return sorted[lo]
	}
	frac := pos - float64(lo)
	return sorted[lo]*(1-frac) + sorted[hi]*frac
}

// ComputeStats calculates window statistics used by the 20 normalization methods.
func ComputeStats(window []float64) Stats {
	if len(window) == 0 {
		return Stats{DecimalDiv: 1}
	}
	sorted := make([]float64, len(window))
	copy(sorted, window)
	sort.Float64s(sorted)

	n := len(sorted)
	sum := 0.0
	l1 := 0.0
	l2Sq := 0.0
	maxAbs := 0.0
	for _, v := range sorted {
		sum += v
		av := math.Abs(v)
		l1 += av
		l2Sq += v * v
		if av > maxAbs {
			maxAbs = av
		}
	}
	mean := sum / float64(n)

	varSq := 0.0
	for _, v := range sorted {
		d := v - mean
		varSq += d * d
	}
	popStd := math.Sqrt(varSq / float64(n))
	sampleStd := popStd
	if n > 1 {
		sampleStd = math.Sqrt(varSq / float64(n-1))
	}

	med := quantileSorted(sorted, 0.5)
	q1 := quantileSorted(sorted, 0.25)
	q3 := quantileSorted(sorted, 0.75)

	absDevs := make([]float64, n)
	for i, v := range sorted {
		absDevs[i] = math.Abs(v - med)
	}
	sort.Float64s(absDevs)
	mad := quantileSorted(absDevs, 0.5)

	decDiv := 1.0
	if maxAbs >= 1.0 {
		j := math.Ceil(math.Log10(maxAbs + 1e-12))
		decDiv = math.Pow(10, j)
	}

	return Stats{
		Sorted:     sorted,
		N:          n,
		Min:        sorted[0],
		Max:        sorted[n-1],
		Mean:       mean,
		PopStd:     popStd,
		SampleStd:  sampleStd,
		Median:     med,
		Q1:         q1,
		Q3:         q3,
		IQR:        q3 - q1,
		MAD:        mad,
		MaxAbs:     maxAbs,
		L1Norm:     l1,
		L2Norm:     math.Sqrt(l2Sq),
		DecimalDiv: decDiv,
	}
}

// rankFraction returns the empirical rank fraction in [0, 1] and percentile in [0, 100].
func rankFraction(x float64, sorted []float64) (rankNorm float64, pct float64) {
	n := len(sorted)
	if n <= 1 {
		return 0.5, 50.0
	}
	less := 0
	equal := 0
	for _, v := range sorted {
		if v < x {
			less++
		} else if v == x {
			equal++
		}
	}
	// Average rank (1-based)
	avgRank := float64(less) + 0.5*float64(equal+1)
	if equal == 0 {
		avgRank = float64(less) + 1.0
	}
	rankNorm = (avgRank - 1.0) / float64(n-1)
	if rankNorm < 0 {
		rankNorm = 0
	} else if rankNorm > 1 {
		rankNorm = 1
	}
	pct = rankNorm * 100.0
	return rankNorm, pct
}

// inverseNormalCDF approximates Phi^-1(p) for p in (0, 1) using Acklam's algorithm.
func inverseNormalCDF(p float64) float64 {
	if p <= 0.0 {
		p = 1e-6
	} else if p >= 1.0 {
		p = 1.0 - 1e-6
	}
	const (
		a1 = -3.969683028665376e+01
		a2 = 2.209460984245205e+02
		a3 = -2.759285104469687e+02
		a4 = 1.383577518672690e+02
		a5 = -3.066479806614716e+01
		a6 = 2.506628277459239e+00

		b1 = -5.447609879822406e+01
		b2 = 1.615858368580409e+02
		b3 = -1.556989798598866e+02
		b4 = 6.680131188771972e+01
		b5 = -1.328068155288572e+01

		c1 = -7.784894002430293e-03
		c2 = -3.223964580411365e-01
		c3 = -2.400758277161838e+00
		c4 = -2.549732539343734e+00
		c5 = 4.374664141464968e+00
		c6 = 2.938163982698783e+00

		d1 = 7.784695709041462e-03
		d2 = 3.224671290700398e-01
		d3 = 2.445134137142996e+00
		d4 = 3.754408661907416e+00
	)
	pLow := 0.02425
	pHigh := 1.0 - pLow
	if p < pLow {
		q := math.Sqrt(-2.0 * math.Log(p))
		return (((((c1*q+c2)*q+c3)*q+c4)*q+c5)*q + c6) / ((((d1*q+d2)*q+d3)*q+d4)*q + 1.0)
	}
	if p <= pHigh {
		q := p - 0.5
		r := q * q
		return (((((a1*r+a2)*r+a3)*r+a4)*r+a5)*r + a6) * q / (((((b1*r+b2)*r+b3)*r+b4)*r+b5)*r + 1.0)
	}
	q := math.Sqrt(-2.0 * math.Log(1.0-p))
	return -(((((c1*q+c2)*q+c3)*q+c4)*q+c5)*q + c6) / ((((d1*q+d2)*q+d3)*q+d4)*q + 1.0)
}

func boxCox(x, minVal, lambda float64) float64 {
	shifted := x
	if shifted <= 0 {
		shift := 1.0
		if minVal <= 0 {
			shift = math.Abs(minVal) + 1.0
		}
		shifted = x + shift
		if shifted <= 0 {
			shifted = 1e-6
		}
	}
	if math.Abs(lambda) < 1e-9 {
		return math.Log(shifted)
	}
	return (math.Pow(shifted, lambda) - 1.0) / lambda
}

func yeoJohnson(x, lambda float64) float64 {
	if x >= 0 {
		if math.Abs(lambda) < 1e-9 {
			return math.Log1p(x)
		}
		return (math.Pow(x+1.0, lambda) - 1.0) / lambda
	}
	if math.Abs(lambda-2.0) < 1e-9 {
		return -math.Log1p(-x)
	}
	return -(math.Pow(-x+1.0, 2.0-lambda) - 1.0) / (2.0 - lambda)
}

// ComputeAll computes all 20 statistical normalization & transformation methods for value x over window.
func ComputeAll(x float64, window []float64, opts Options) map[string]float64 {
	if len(window) == 0 {
		window = []float64{x}
	}
	st := ComputeStats(window)

	minMax := 0.0
	meanNorm := 0.0
	if st.Max != st.Min {
		span := st.Max - st.Min
		minMax = (x - st.Min) / span
		meanNorm = (x - st.Mean) / span
	}

	zScore := 0.0
	if st.PopStd > 0 {
		zScore = (x - st.Mean) / st.PopStd
	}

	standardScore := 0.0
	if st.SampleStd > 0 {
		standardScore = (x - st.Mean) / st.SampleStd
	}

	maxAbs := 0.0
	if st.MaxAbs > 0 {
		maxAbs = x / st.MaxAbs
	}

	decimalScaling := x / st.DecimalDiv

	robust := 0.0
	if st.IQR > 0 {
		robust = (x - st.Median) / st.IQR
	}

	medianNorm := 0.0
	if st.MAD > 0 {
		medianNorm = (x - st.Median) / st.MAD
	}

	rankNorm, pct := rankFraction(x, st.Sorted)
	quantileNorm := rankNorm
	if st.N > 1 {
		quantileNorm = (rankNorm*float64(st.N-1) + 0.5) / float64(st.N)
	}

	l1 := 0.0
	if st.L1Norm > 0 {
		l1 = x / st.L1Norm
	}

	l2 := 0.0
	if st.L2Norm > 0 {
		l2 = x / st.L2Norm
	}

	logVal := 0.0
	if x > 0 {
		logVal = math.Log(x)
	}

	log1pVal := 0.0
	if x > -1.0 {
		log1pVal = math.Log1p(x)
	}

	bcLambda := opts.BoxCoxLambda
	yjLambda := opts.YeoJohnsonLambda
	powExp := opts.PowerExponent
	if powExp == 0 {
		powExp = 0.5
	}
	powerVal := math.Copysign(math.Pow(math.Abs(x), powExp), x)

	gaussianVal := inverseNormalCDF(quantileNorm)

	lowPct := opts.WinsorLowPct / 100.0
	highPct := opts.WinsorHighPct / 100.0
	if highPct <= lowPct {
		lowPct, highPct = 0.05, 0.95
	}
	loBound := quantileSorted(st.Sorted, lowPct)
	hiBound := quantileSorted(st.Sorted, highPct)
	winsorVal := x
	if winsorVal < loBound {
		winsorVal = loBound
	} else if winsorVal > hiBound {
		winsorVal = hiBound
	}

	return map[string]float64{
		"minMax":         round6(minMax),
		"zScore":         round6(zScore),
		"standardScore":  round6(standardScore),
		"mean":           round6(meanNorm),
		"maxAbs":         round6(maxAbs),
		"decimalScaling": round6(decimalScaling),
		"robust":         round6(robust),
		"median":         round6(medianNorm),
		"quantile":       round6(quantileNorm),
		"rank":           round6(rankNorm),
		"percentile":     round6(pct),
		"l1":             round6(l1),
		"l2":             round6(l2),
		"log":            round6(logVal),
		"log1p":          round6(log1pVal),
		"boxCox":         round6(boxCox(x, st.Min, bcLambda)),
		"yeoJohnson":     round6(yeoJohnson(x, yjLambda)),
		"power":          round6(powerVal),
		"gaussian":       round6(gaussianVal),
		"winsorization":  round6(winsorVal),
	}
}

// ParseOptionsFromPayload extracts optional normalization hyperparameters from a telemetry payload.
func ParseOptionsFromPayload(raw map[string]any) Options {
	opts := DefaultOptions()
	if raw == nil {
		return opts
	}
	parseOpt := func(key string, target *float64) {
		if v, ok := raw[key]; ok && v != nil {
			if f, err := strconv.ParseFloat(strings.TrimSpace(toStr(v)), 64); err == nil && !math.IsNaN(f) {
				*target = f
			}
		}
	}
	parseOpt("boxCoxLambda", &opts.BoxCoxLambda)
	parseOpt("yeoJohnsonLambda", &opts.YeoJohnsonLambda)
	parseOpt("powerExponent", &opts.PowerExponent)
	return opts
}

func toStr(v any) string {
	switch t := v.(type) {
	case string:
		return t
	case float64:
		return strconv.FormatFloat(t, 'f', -1, 64)
	case int:
		return strconv.Itoa(t)
	default:
		return ""
	}
}

