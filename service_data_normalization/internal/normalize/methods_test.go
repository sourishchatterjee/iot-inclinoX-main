package normalize

import (
	"math"
	"testing"
)

func TestComputeAll20Methods(t *testing.T) {
	window := []float64{-2.5, 0.0, 1.5, 3.2, 5.0, 10.4}
	res := ComputeAll(3.2, window, DefaultOptions())

	expected := MethodNames()
	if len(expected) != 20 {
		t.Fatalf("expected 20 methods, got %d", len(expected))
	}
	for _, m := range expected {
		v, ok := res[m]
		if !ok {
			t.Errorf("missing method %s in ComputeAll result", m)
		}
		if math.IsNaN(v) || math.IsInf(v, 0) {
			t.Errorf("method %s produced invalid float: %v", m, v)
		}
	}

	// Single-element window edge case
	single := ComputeAll(0.0, []float64{0.0}, DefaultOptions())
	for _, m := range expected {
		v := single[m]
		if math.IsNaN(v) || math.IsInf(v, 0) {
			t.Errorf("single-element method %s produced invalid float: %v", m, v)
		}
	}
}

