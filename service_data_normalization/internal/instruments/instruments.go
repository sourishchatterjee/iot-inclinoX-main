package instruments

import (
	"math"
	"strings"
)

type Category string

const (
	TiltMeter            Category = "Tilt Meter"
	Inclinometer         Category = "Inclinometer"
	Piezometer           Category = "Piezometer"
	RainGauge            Category = "Rain Gauge"
	WaterLevelSensor     Category = "Water Level Sensor"
	RiverLevelSensor     Category = "River Level Sensor"
	Accelerometer        Category = "Accelerometer"
	Seismometer          Category = "Seismometer"
	GPSGNSS              Category = "GPS / GNSS"
	WeatherStation       Category = "Weather Station"
	WindSensor           Category = "Wind Sensor"
	StrainGauge          Category = "Strain Gauge"
	CrackMeter           Category = "Crack Meter"
	SoilMoistureSensor   Category = "Soil Moisture Sensor"
	GasDetector          Category = "Gas Detector"
	StructuralLoadSensor Category = "Structural Load Sensor"
)

type Spec struct {
	Category Category
	Methods  []string
	Unit     string
	MinRange float64
	MaxRange float64
}

func Classify(rawType string) Spec {
	t := strings.ToLower(strings.TrimSpace(rawType))
	switch {
	case strings.Contains(t, "tilt"):
		return Spec{TiltMeter, []string{"zero_calibration", "offset_correction", "temperature_compensation", "kalman_filter"}, "deg", -90, 90}
	case strings.Contains(t, "inclinometer"):
		return Spec{Inclinometer, []string{"depth_alignment", "calibration", "cumulative_displacement"}, "mm", -5000, 5000}
	case strings.Contains(t, "piezo"):
		return Spec{Piezometer, []string{"unit_conversion", "calibration", "temperature_compensation"}, "kPa", -100, 10000}
	case strings.Contains(t, "rain"):
		return Spec{RainGauge, []string{"unit_conversion", "time_aggregation", "cumulative_rainfall"}, "mm", 0, 2000}
	case strings.Contains(t, "river"):
		return Spec{RiverLevelSensor, []string{"datum_correction", "filtering", "rate_of_rise"}, "m", -50, 200}
	case strings.Contains(t, "water"):
		return Spec{WaterLevelSensor, []string{"zero_reference", "offset_correction", "filtering"}, "m", -50, 500}
	case strings.Contains(t, "accel"):
		return Spec{Accelerometer, []string{"bias_correction", "gravity_compensation", "coordinate_transformation"}, "g", -20, 20}
	case strings.Contains(t, "seismo"):
		return Spec{Seismometer, []string{"baseline_correction", "filtering", "frequency_analysis"}, "m/s", -10, 10}
	case strings.Contains(t, "gps") || strings.Contains(t, "gnss"):
		return Spec{GPSGNSS, []string{"coordinate_transformation", "outlier_detection", "datum_validation"}, "deg", -180, 180}
	case strings.Contains(t, "weather"):
		return Spec{WeatherStation, []string{"unit_conversion", "calibration", "range_validation"}, "C", -60, 80}
	case strings.Contains(t, "wind"):
		return Spec{WindSensor, []string{"vector_conversion", "circular_statistics", "filtering"}, "m/s", 0, 150}
	case strings.Contains(t, "strain"):
		return Spec{StrainGauge, []string{"bridge_calibration", "temperature_compensation", "offset_correction"}, "ue", -50000, 50000}
	case strings.Contains(t, "crack"):
		return Spec{CrackMeter, []string{"zero_calibration", "offset_correction", "drift_correction"}, "mm", -500, 500}
	case strings.Contains(t, "soil") || strings.Contains(t, "moisture"):
		return Spec{SoilMoistureSensor, []string{"calibration_curve", "temperature_compensation"}, "%", 0, 100}
	case strings.Contains(t, "gas"):
		return Spec{GasDetector, []string{"zero_span_calibration", "range_validation", "drift_compensation"}, "ppm", 0, 100000}
	case strings.Contains(t, "load") || strings.Contains(t, "force"):
		return Spec{StructuralLoadSensor, []string{"gain_correction", "zero_correction", "linear_calibration"}, "kN", -100000, 100000}
	default:
		cat := strings.TrimSpace(rawType)
		if cat == "" {
			cat = "Generic Sensor"
		}
		return Spec{Category(cat), []string{"dynamic_calibration", "range_validation", "statistical_normalization"}, "", -1e9, 1e9}
	}
}

// ApplyCompensation performs Steps 15-17 (linear calibration, zero-reference offset, temp compensation).
func ApplyCompensation(val, gain, offset, refZero, tempC, tempCoeff float64) float64 {
	if gain == 0 {
		gain = 1.0
	}
	calibrated := val*gain + offset
	refCorrected := calibrated - refZero
	tempCompensated := refCorrected - tempCoeff*(tempC-25.0)
	return math.Round(tempCompensated*10000) / 10000
}

