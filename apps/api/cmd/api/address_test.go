package main

import "testing"

func TestListenAddress(t *testing.T) {
	for _, test := range []struct {
		name, addr, port, want string
	}{
		{name: "local default", want: "127.0.0.1:8080"},
		{name: "Render port", port: "10000", want: "0.0.0.0:10000"},
		{name: "explicit override", addr: "127.0.0.1:9000", port: "invalid", want: "127.0.0.1:9000"},
		{name: "zero", port: "0"},
		{name: "overflow", port: "65536"},
		{name: "not numeric", port: "invalid"},
	} {
		t.Run(test.name, func(t *testing.T) {
			got, err := listenAddress(test.addr, test.port)
			if got != test.want || (err != nil) != (test.want == "") {
				t.Fatalf("listenAddress = (%q, %v), want %q", got, err, test.want)
			}
		})
	}
}

func TestMigrateOnStartRequiresExplicitDirectURL(t *testing.T) {
	t.Setenv("DATABASE_DIRECT_URL", "")
	if err := migrateOnStart(t.Context(), "false"); err != nil {
		t.Fatalf("disabled migrations: %v", err)
	}
	err := migrateOnStart(t.Context(), "true")
	if err == nil || err.Error() != "DATABASE_DIRECT_URL is required" {
		t.Fatalf("enabled migrations with missing direct URL = %v", err)
	}
}
