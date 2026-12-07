package main

import "testing"

func TestRunRejectsInvalidArguments(t *testing.T) {
	for _, test := range []struct {
		name string
		args []string
		want string
	}{
		{"unknown command", []string{"unknown"}, `unknown command "unknown"`},
		{"extra OpenAPI argument", []string{"openapi", "unexpected"}, `unexpected argument "unexpected"`},
	} {
		t.Run(test.name, func(t *testing.T) {
			if err := run(test.args); err == nil || err.Error() != test.want {
				t.Errorf("run(%q) = %v, want %q", test.args, err, test.want)
			}
		})
	}
}
