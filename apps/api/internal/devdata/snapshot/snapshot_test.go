package snapshot

import (
	"bytes"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
)

func TestSyntheticSnapshot(t *testing.T) {
	value := NewSynthetic()
	if len(value.Products) != 400 || len(value.HomeBlocks) != 5 || len(value.Offers) != 400 {
		t.Fatalf("synthetic snapshot has %d products, %d home blocks and %d offers",
			len(value.Products), len(value.HomeBlocks), len(value.Offers))
	}

	for _, product := range value.Products {
		if product.Description == nil || strings.TrimSpace(*product.Description) == "" || len(product.ActivationSteps) == 0 {
			t.Errorf("%s is missing a description or activation steps", product.Slug)
		}
	}

	first := filepath.Join(t.TempDir(), "catalog.json")
	second := filepath.Join(t.TempDir(), "catalog.json")
	if err := Write(first, value); err != nil {
		t.Fatal(err)
	}
	slices.Reverse(value.Products)
	slices.Reverse(value.Offers)
	if err := Write(second, value); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(readFile(t, first), readFile(t, second)) {
		t.Fatal("snapshot bytes depend on entity input order")
	}

	loaded, err := Read(first)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(loaded.HomeBlocks, value.HomeBlocks) {
		t.Fatal("snapshot writing changed editorial order")
	}
}

func TestWritePreservesSnapshotOnValidationFailure(t *testing.T) {
	path := filepath.Join(t.TempDir(), "catalog.json")
	value := NewSynthetic()
	if err := Write(path, value); err != nil {
		t.Fatal(err)
	}
	before := readFile(t, path)
	value.Offers[0].SellerSlug = "missing-seller"
	if err := Write(path, value); err == nil {
		t.Fatal("write accepted an invalid offer")
	}
	if !bytes.Equal(before, readFile(t, path)) {
		t.Fatal("failed write changed the previous snapshot")
	}
}

func readFile(t *testing.T, path string) []byte {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return data
}
