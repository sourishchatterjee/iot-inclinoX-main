package receivers

import (
	"bufio"
	"encoding/json"
	"log"
	"net"
	"strings"
)

func StartTCP(port string, handler IngestHandler) {
	ln, err := net.Listen("tcp", ":"+port)
	if err != nil {
		log.Printf("❌ [DataNormalization:TCP] Listen error: %v", err)
		return
	}

	log.Printf("✅ [DataNormalization:TCP] Listening on [::]:%s (IPv4 + IPv6)", port)

	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				continue
			}
			go handleTCPConn(conn, handler)
		}
	}()
}

func handleTCPConn(conn net.Conn, handler IngestHandler) {
	defer conn.Close()
	proto := "tcp4"
	if addr, ok := conn.RemoteAddr().(*net.TCPAddr); ok && addr.IP != nil && addr.IP.To4() == nil {
		proto = "tcp6"
	}

	scanner := bufio.NewScanner(conn)
	scanner.Buffer(make([]byte, 64*1024), 4*1024*1024)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		var payload map[string]any
		if err := json.Unmarshal([]byte(line), &payload); err == nil && payload != nil {
			_ = handler(payload, proto, "")
		}
	}
}

