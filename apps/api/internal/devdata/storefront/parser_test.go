package storefront

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestParsePageGoldens(t *testing.T) {
	for _, test := range []struct {
		name    string
		listing bool
	}{
		{name: "listing", listing: true},
		{name: "product"},
	} {
		t.Run(test.name, func(t *testing.T) {
			fixture := readParserFixture(t, test.name+".html")
			got, err := parsePage(bytes.NewReader(fixture), test.listing)
			if err != nil {
				t.Fatal(err)
			}
			var actual bytes.Buffer
			encoder := json.NewEncoder(&actual)
			encoder.SetEscapeHTML(false)
			encoder.SetIndent("", "  ")
			if err := encoder.Encode(got); err != nil {
				t.Fatal(err)
			}
			want := readParserFixture(t, test.name+".golden.json")
			if !bytes.Equal(actual.Bytes(), want) {
				t.Errorf("parsed snapshot fields\n got: %s\nwant: %s", actual.Bytes(), want)
			}
		})
	}
}

func TestParsePageRejectsMissingOrWrongContext(t *testing.T) {
	tests := []struct {
		name string
		html string
		want string
	}{
		{
			name: "missing state",
			html: "<html><title>Unavailable</title></html>",
			want: "missing __APOLLO_STATE__",
		},
		{
			name: "invalid state",
			html: `<script id="__APOLLO_STATE__">invalid json</script>`,
			want: "decode __APOLLO_STATE__",
		},
		{
			name: "missing result edges",
			html: `<script id="__APOLLO_STATE__">{"ROOT_QUERY":{"search({\"context\":{\"country\":\"LT\",\"language\":\"en\",\"region\":\"lithuania\"},\"price\":{\"currency\":\"EUR\"}})":{"results":{}}}}</script>`,
			want: "missing valid edges",
		},
		{
			name: "wrong currency",
			html: strings.ReplaceAll(string(readParserFixture(t, "listing.html")), "EUR", "USD"),
			want: "no search data for LT, en, Lithuania in EUR",
		},
		{
			name: "wrong country",
			html: strings.ReplaceAll(string(readParserFixture(t, "listing.html")), "LT", "US"),
			want: "no search data for LT, en, Lithuania in EUR",
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			_, err := parsePage(strings.NewReader(test.html), true)
			if err == nil || !strings.Contains(err.Error(), test.want) {
				t.Fatalf("got error %v, want %q", err, test.want)
			}
		})
	}
}

func readParserFixture(t *testing.T, name string) []byte {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("testdata", name))
	if err != nil {
		t.Fatal(err)
	}
	return data
}
