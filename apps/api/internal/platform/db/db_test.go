package db

import (
	"strings"
	"testing"
)

func TestLoadConfigUsesLocalComposePort(t *testing.T) {
	t.Setenv("DATABASE_URL", "")
	t.Setenv("POSTGRES_PORT", "15432")

	config, err := LoadConfig()
	if err != nil {
		t.Fatal(err)
	}
	if config.ConnConfig.Host != "127.0.0.1" || config.ConnConfig.Port != 15432 ||
		config.ConnConfig.User != "eneba" || config.ConnConfig.Database != "eneba" {
		t.Error("configuration did not use the local database with the configured port")
	}
}

func TestLoadConfigHidesMalformedDatabaseURL(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://eneba:example-secret@127.0.0.1:wrong/eneba")
	t.Setenv("POSTGRES_PORT", "15432")

	_, err := LoadConfig()
	if err == nil || !strings.Contains(err.Error(), "DATABASE_URL") ||
		strings.Contains(err.Error(), "example-secret") {
		t.Error("expected a DATABASE_URL error without credential data")
	}
}
