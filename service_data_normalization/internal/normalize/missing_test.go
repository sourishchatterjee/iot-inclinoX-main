package normalize

import (
	"math"
	"testing"
)

func TestComputeMissingAll15Methods(t *testing.T) {
	baseTs := int64(1797300000000)
	window := []TSPoint{
		{TimestampMs: baseTs + 0*60_000, Value: 1.0},
		{TimestampMs: baseTs + 1*60_000, Value: 1.2},
		{TimestampMs: baseTs + 2*60_000, Value: 1.4},
		{TimestampMs: baseTs + 3*60_000, Value: 1.6},
		{TimestampMs: baseTs + 4*60_000, Value: 1.8},
	}
	curr := TSPoint{TimestampMs: baseTs + 5*60_000, Value: 0}
	res := ComputeMissingAll(curr, true, window, 1.75)

	expected := MissingMethodNames()
	if len(expected) != 15 {
		t.Fatalf("expected 15 missing-data methods, got %d", len(expected))
	}
	if !res.IsMissing || res.Flag != "missing" {
		t.Errorf("expected IsMissing=true and Flag='missing'")
	}
	for _, m := range expected {
		v, ok := res.Methods[m]
		if !ok {
			t.Errorf("missing method %s", m)
		}
		if math.IsNaN(v) || math.IsInf(v, 0) {
			t.Errorf("method %s produced invalid float: %v", m, v)
		}
	}
	if res.Methods["missingDataFlagging"] != 1.0 {
		t.Errorf("expected missingDataFlagging=1, got %v", res.Methods["missingDataFlagging"])
	}
}

