package main

import (
	"errors"
	"net"
	"strconv"
)

func listenAddress(addr, port string) (string, error) {
	if addr != "" {
		return addr, nil
	}
	if port == "" {
		return "127.0.0.1:8080", nil
	}
	number, err := strconv.ParseUint(port, 10, 16)
	if err != nil || number == 0 {
		return "", errors.New("PORT must be a port number from 1 to 65535")
	}
	return net.JoinHostPort("0.0.0.0", strconv.FormatUint(number, 10)), nil
}
