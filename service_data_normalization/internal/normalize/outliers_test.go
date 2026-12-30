package normalize

import (
	"math"
	"testing"
)

func TestComputeOutliersAll12Methods(t *testing.T) {
	window := []float64{1.0, 1.1, 1.05, 0.98, 1.02, 1.03, 0.99, 1.04, 1.01, 1.02}
	expected := OutlierMethodNames()
	if len(expected) != 12 {
		t.Fatalf("expected 12 outlier methods, got %d", len(expected))
	}

	// Normal observation
	normalRes := ComputeOutliersAll(1.02, window)
	for _, m := range expected {
		r, ok := normalRes[m]
		if !ok {
			t.Errorf("missing outlier method %s", m)
		}
		if math.IsNaN(r.Score) || math.IsNaN(r.Corrected) {
			t.Errorf("method %s produced NaN on normal point", m)
		}
	}

	// Extreme spike outlier
	spikeRes := ComputeOutliersAll(25.0, window)
	flaggedCount := 0
	for _, m := range expected {
		r := spikeRes[m]
		if r.IsOutlier {
			flaggedCount++
		}
		if math.IsNaN(r.Score) || math.IsNaN(r.Corrected) {
			t.Errorf("method %s produced NaN on spike", m)
		}
	}
	if flaggedCount < 10 {
		t.Errorf("expected most methods to flag 25.0 spike, only flagged %d", flaggedCount)
	}
}

