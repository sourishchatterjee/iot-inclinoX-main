package normalize

import (
	"math"
	"sort"
)

// OutlierMethodResult captures detection status, anomaly score, and corrected value for one method.
type OutlierMethodResult struct {
	IsOutlier bool    `json:"isOutlier"`
	Score     float64 `json:"score"`
	Corrected float64 `json:"corrected"`
}

// OutlierMethodNames returns the canonical keys for all 12 outlier detection & correction methods.
func OutlierMethodNames() []string {
	return []string{
		"zScoreOutlier",
		"modifiedZScore",
		"iqr",
		"hampel",
		"mad",
		"tukeyFences",
		"grubbsTest",
		"isolationForest",
		"lof",
		"dbscan",
		"oneClassSvm",
		"autoencoder",
	}
}

func clampVal(v, lo, hi float64) float64 {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

// cFactor is the average path length of unsuccessful search in a BST of size n.
func cFactor(n int) float64 {
	if n <= 1 {
		return 0
	}
	if n == 2 {
		return 1
	}
	fn := float64(n)
	return 2.0*(math.Log(fn-1.0)+0.5772156649) - 2.0*(fn-1.0)/fn
}

// isolationPathLength computes deterministic split-tree depth for x in sorted slice.
func isolationPathLength(x float64, sorted []float64, depth, maxDepth int, seed uint64) float64 {
	n := len(sorted)
	if n <= 1 || depth >= maxDepth {
		return float64(depth) + cFactor(n)
	}
	lo, hi := sorted[0], sorted[n-1]
	if hi <= lo {
		return float64(depth) + cFactor(n)
	}
	// Deterministic pseudo-random split in (lo, hi)
	seed = seed*6364136223846793005 + 1442695040888963407
	frac := float64((seed>>33)&0x7fffffff) / float64(0x7fffffff)
	split := lo + frac*(hi-lo)

	idx := sort.SearchFloat64s(sorted, split)
	if x < split {
		return isolationPathLength(x, sorted[:idx], depth+1, maxDepth, seed+1)
	}
	return isolationPathLength(x, sorted[idx:], depth+1, maxDepth, seed+2)
}

// ComputeOutliersAll runs all 12 outlier detection and correction methods on value x over window.
func ComputeOutliersAll(x float64, window []float64) map[string]OutlierMethodResult {
	if len(window) == 0 {
		window = []float64{x}
	}
	st := ComputeStats(window)
	n := st.N
	med := st.Median

	// 1. Z-Score Outlier Detection
	zScore := 0.0
	zOut := false
	zCorr := x
	if st.PopStd > 0 {
		zScore = math.Abs(x-st.Mean) / st.PopStd
		if zScore > 3.0 {
			zOut = true
			zCorr = clampVal(x, st.Mean-3.0*st.PopStd, st.Mean+3.0*st.PopStd)
		}
	}

	// 2. Modified Z-Score
	modZScore := 0.0
	modZOut := false
	modZCorr := x
	if st.MAD > 0 {
		modZScore = 0.6745 * math.Abs(x-med) / st.MAD
		if modZScore > 3.5 {
			modZOut = true
			modZCorr = med
		}
	}

	// 3. IQR Method
	iqrScore := 0.0
	iqrOut := false
	iqrCorr := x
	if st.IQR > 0 {
		lo := st.Q1 - 1.5*st.IQR
		hi := st.Q3 + 1.5*st.IQR
		if x < lo {
			iqrScore = (lo - x) / st.IQR
			iqrOut = true
			iqrCorr = lo
		} else if x > hi {
			iqrScore = (x - hi) / st.IQR
			iqrOut = true
			iqrCorr = hi
		}
	}

	// 4. Hampel Filter
	hampelSigma := 1.4826 * st.MAD
	hampelScore := 0.0
	hampelOut := false
	hampelCorr := x
	if hampelSigma > 0 {
		hampelScore = math.Abs(x-med) / hampelSigma
		if hampelScore > 3.0 {
			hampelOut = true
			hampelCorr = med
		}
	}

	// 5. Median Absolute Deviation (MAD)
	madScore := 0.0
	madOut := false
	madCorr := x
	if st.MAD > 0 {
		madScore = math.Abs(x-med) / st.MAD
		if madScore > 3.0 {
			madOut = true
			madCorr = med
		}
	}

	// 6. Tukey's Fences (outer fence k = 3.0)
	tukeyScore := 0.0
	tukeyOut := false
	tukeyCorr := x
	if st.IQR > 0 {
		lo := st.Q1 - 3.0*st.IQR
		hi := st.Q3 + 3.0*st.IQR
		if x < lo {
			tukeyScore = (lo - x) / st.IQR
			tukeyOut = true
			tukeyCorr = lo
		} else if x > hi {
			tukeyScore = (x - hi) / st.IQR
			tukeyOut = true
			tukeyCorr = hi
		}
	}

	// 7. Grubbs' Test
	grubbsG := 0.0
	grubbsOut := false
	grubbsCorr := x
	if n >= 3 && st.SampleStd > 0 {
		grubbsG = math.Abs(x-st.Mean) / st.SampleStd
		// Approximate critical G for alpha=0.05
		fn := float64(n)
		tApprox := 1.96 + 2.4/fn
		gCrit := ((fn - 1.0) / math.Sqrt(fn)) * math.Sqrt((tApprox*tApprox)/(fn-2.0+tApprox*tApprox))
		if grubbsG > gCrit {
			grubbsOut = true
			grubbsCorr = st.Mean
		}
	}

	// 8. Isolation Forest (16 deterministic trees)
	isoScore := 0.5
	isoOut := false
	isoCorr := x
	if n >= 4 && st.Max > st.Min {
		const numTrees = 16
		maxDepth := int(math.Ceil(math.Log2(float64(n)))) + 1
		pathSum := 0.0
		for t := 0; t < numTrees; t++ {
			pathSum += isolationPathLength(x, st.Sorted, 0, maxDepth, uint64(t+1)*97)
		}
		avgPath := pathSum / float64(numTrees)
		c := cFactor(n)
		if c > 0 {
			isoScore = math.Pow(2.0, -avgPath/c)
		}
		if isoScore > 0.65 {
			isoOut = true
			isoCorr = med
		}
	}

	// 9. Local Outlier Factor (LOF)
	lofScore := 1.0
	lofOut := false
	lofCorr := x
	if n >= 4 && st.Max > st.Min {
		k := 5
		if k >= n {
			k = n - 1
		}
		dists := make([]float64, n)
		for i, v := range st.Sorted {
			dists[i] = math.Abs(x - v)
		}
		sort.Float64s(dists)
		kDistX := dists[k-1]
		if kDistX < 1e-9 {
			kDistX = 1e-9
		}
		// Average nearest-neighbor spacing in window
		avgStep := (st.Max - st.Min) / float64(n-1)
		if avgStep < 1e-9 {
			avgStep = 1e-9
		}
		lofScore = kDistX / (avgStep * float64(k) * 0.5)
		if lofScore > 2.0 {
			lofOut = true
			lofCorr = med
		}
	}

	// 10. DBSCAN Outlier Detection
	eps := math.Max(st.IQR, st.PopStd)
	if eps < 1e-6 {
		eps = 1.0
	}
	minPts := 2
	if n >= 9 {
		minPts = 3
	}
	neighbors := 0
	for _, v := range st.Sorted {
		if math.Abs(x-v) <= eps {
			neighbors++
		}
	}
	dbscanOut := n >= 4 && neighbors < minPts
	dbscanScore := 0.0
	if n > 0 {
		dbscanScore = 1.0 - float64(neighbors)/float64(n)
	}
	dbscanCorr := x
	if dbscanOut {
		dbscanCorr = med
	}

	// 11. One-Class SVM (RBF kernel density)
	svmScore := 0.0
	svmOut := false
	svmCorr := x
	if n >= 3 && st.PopStd > 0 {
		gamma := 1.0 / (2.0 * st.PopStd * st.PopStd)
		density := 0.0
		for _, v := range st.Sorted {
			d := x - v
			density += math.Exp(-gamma * d * d)
		}
		density /= float64(n)
		svmScore = 1.0 - density
		if density < 0.05 {
			svmOut = true
			svmCorr = med
		}
	}

	// 12. Autoencoder-Based Anomaly Detection (1D bottleneck reconstruction)
	aeScore := 0.0
	aeOut := false
	aeCorr := x
	if n >= 3 && st.PopStd > 0 {
		reconstructed := st.Mean + 0.5*(med-st.Mean)
		aeScore = math.Abs(x-reconstructed) / st.PopStd
		if aeScore > 3.0 {
			aeOut = true
			aeCorr = clampVal(x, reconstructed-2.5*st.PopStd, reconstructed+2.5*st.PopStd)
		}
	}

	return map[string]OutlierMethodResult{
		"zScoreOutlier":   {IsOutlier: zOut, Score: round6(zScore), Corrected: round6(zCorr)},
		"modifiedZScore":  {IsOutlier: modZOut, Score: round6(modZScore), Corrected: round6(modZCorr)},
		"iqr":             {IsOutlier: iqrOut, Score: round6(iqrScore), Corrected: round6(iqrCorr)},
		"hampel":          {IsOutlier: hampelOut, Score: round6(hampelScore), Corrected: round6(hampelCorr)},
		"mad":             {IsOutlier: madOut, Score: round6(madScore), Corrected: round6(madCorr)},
		"tukeyFences":     {IsOutlier: tukeyOut, Score: round6(tukeyScore), Corrected: round6(tukeyCorr)},
		"grubbsTest":      {IsOutlier: grubbsOut, Score: round6(grubbsG), Corrected: round6(grubbsCorr)},
		"isolationForest": {IsOutlier: isoOut, Score: round6(isoScore), Corrected: round6(isoCorr)},
		"lof":             {IsOutlier: lofOut, Score: round6(lofScore), Corrected: round6(lofCorr)},
		"dbscan":          {IsOutlier: dbscanOut, Score: round6(dbscanScore), Corrected: round6(dbscanCorr)},
		"oneClassSvm":     {IsOutlier: svmOut, Score: round6(svmScore), Corrected: round6(svmCorr)},
		"autoencoder":     {IsOutlier: aeOut, Score: round6(aeScore), Corrected: round6(aeCorr)},
	}
}

