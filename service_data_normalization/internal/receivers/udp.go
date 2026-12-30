package receivers

import (
	"encoding/json"
	"log"
	"net"
	"strings"
)

func StartUDP(port string, handler IngestHandler) {
	startOne := func(network, addr, proto string) {
		pc, err := net.ListenPacket(network, addr)
		if err != nil {
			log.Printf("⚠️ [DataNormalization:%s] Bind notice (%s): %v", strings.ToUpper(proto), addr, err)
			return
		}
		log.Printf("✅ [DataNormalization:%s] Listening on %s", strings.ToUpper(proto), addr)

		go func() {
			buf := make([]byte, 64*1024)
			for {
				n, _, err := pc.ReadFrom(buf)
				if err != nil {
					continue
				}
				raw := strings.TrimSpace(string(buf[:n]))
				if raw == "" {
					continue
				}
				var payload map[string]any
				if err := json.Unmarshal([]byte(raw), &payload); err == nil && payload != nil {
					_ = handler(payload, proto, "")
				}
			}
		}()
	}

	startOne("udp4", "0.0.0.0:"+port, "udp4")
	startOne("udp6", "[::]:"+port, "udp6")
}

