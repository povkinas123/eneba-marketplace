package main

import "testing"

func TestProductionSeedConfig(t *testing.T) {
	for _, test := range []struct {
		name, dsn string
		ok        bool
	}{
		{name: "missing"},
		{name: "non-Neon", dsn: "postgres://test:example-secret@ep-example.net/eneba?sslmode=require"},
		{name: "loopback", dsn: "postgres://test:example-secret@127.0.0.1/eneba?sslmode=require"},
		{name: "pooled", dsn: "postgres://test:example-secret@ep-example-pooler.eu-central-1.aws.neon.tech/eneba?sslmode=require"},
		{name: "TLS optional", dsn: "postgres://test:example-secret@ep-example.eu-central-1.aws.neon.tech/eneba?sslmode=prefer"},
		{name: "TLS disabled", dsn: "postgres://test:example-secret@ep-example.eu-central-1.aws.neon.tech/eneba?sslmode=disable"},
		{name: "direct", dsn: "postgres://test:example-secret@ep-example.eu-central-1.aws.neon.tech/eneba?sslmode=require&channel_binding=require", ok: true},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Setenv("DATABASE_DIRECT_URL", test.dsn)
			_, err := loadSeedConfig(true)
			if (err == nil) != test.ok {
				t.Errorf("loadSeedConfig success = %v, want %v", err == nil, test.ok)
			}
		})
	}
}

func TestProductionSeedRejectsOtherModes(t *testing.T) {
	for _, args := range [][]string{{"--production", "--account"}, {"--production", "--snapshot", "custom.json"}} {
		err := run(t.Context(), args)
		if err == nil || err.Error() != "production seed uses only the committed synthetic snapshot and cannot seed account fixtures" {
			t.Errorf("run %q = %v", args, err)
		}
	}
}
