package receivers

type IngestHandler func(raw map[string]any, protocol string, paramDeviceID string) error

