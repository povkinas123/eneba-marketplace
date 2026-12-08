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

func TestLoadDirectConfig(t *testing.T) {
	for _, test := range []struct {
		name, dsn, wantHost, wantError string
	}{
		{name: "missing", wantError: "DATABASE_DIRECT_URL is required"},
		{name: "malformed", dsn: "postgres://test:example-secret@127.0.0.1:wrong/eneba", wantError: "invalid DATABASE_DIRECT_URL"},
		{
			name:      "pooled",
			dsn:       "postgres://test:example-secret@ep-example-pooler.eu-central-1.aws.neon.tech/eneba?sslmode=require",
			wantError: "DATABASE_DIRECT_URL must use a direct PostgreSQL connection",
		},
		{
			name:     "direct",
			dsn:      "postgres://test:example-secret@ep-example.eu-central-1.aws.neon.tech/eneba?sslmode=require&channel_binding=require",
			wantHost: "ep-example.eu-central-1.aws.neon.tech",
		},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Setenv("DATABASE_DIRECT_URL", test.dsn)
			config, err := LoadDirectConfig()
			if test.wantError != "" {
				if err == nil || err.Error() != test.wantError {
					t.Error("expected a direct connection configuration error without credentials")
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if config.ConnConfig.Host != test.wantHost {
				t.Errorf("configured host = %q, want %q", config.ConnConfig.Host, test.wantHost)
			}
		})
	}
}
