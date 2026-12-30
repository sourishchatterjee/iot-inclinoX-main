package normalize

import (
	"math"
	"testing"
)

func TestComputeTimeSeriesAll20Methods(t *testing.T) {
	baseTs := int64(1797300000000)
	window := []TSPoint{
		{TimestampMs: baseTs + 0*60_000, Value: 1.0},
		{TimestampMs: baseTs + 1*60_000, Value: 1.2},
		{TimestampMs: baseTs + 2*60_000, Value: 1.5},
		{TimestampMs: baseTs + 3*60_000, Value: 1.4},
		{TimestampMs: baseTs + 4*60_000, Value: 1.8},
		{TimestampMs: baseTs + 5*60_000, Value: 2.1},
	}
	curr := window[len(window)-1]
	res := ComputeTimeSeriesAll(curr, window, DefaultTSOptions())

	expected := TimeSeriesMethodNames()
	if len(expected) != 20 {
		t.Fatalf("expected 20 time-series methods, got %d", len(expected))
	}
	for _, m := range expected {
		v, ok := res[m]
		if !ok {
			t.Errorf("missing time-series method %s", m)
		}
		if math.IsNaN(v) || math.IsInf(v, 0) {
			t.Errorf("method %s produced invalid float: %v", m, v)
		}
	}

	// Single-point edge case
	single := ComputeTimeSeriesAll(TSPoint{TimestampMs: baseTs, Value: 0}, []TSPoint{{TimestampMs: baseTs, Value: 0}}, DefaultTSOptions())
	for _, m := range expected {
		v := single[m]
		if math.IsNaN(v) || math.IsInf(v, 0) {
			t.Errorf("single-point method %s produced invalid float: %v", m, v)
		}
	}
}

