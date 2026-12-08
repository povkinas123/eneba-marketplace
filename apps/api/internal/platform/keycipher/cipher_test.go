package keycipher

import (
	"bytes"
	"encoding/base64"
	"errors"
	"testing"

	"github.com/google/uuid"
)

func TestCipherAuthenticatesTheInventoryKey(t *testing.T) {
	cipher, err := New(base64.StdEncoding.EncodeToString(make([]byte, 32)))
	if err != nil {
		t.Fatal(err)
	}
	const demoCode = "DEMO-NONREDEEMABLE"
	id := uuid.New()
	first, err := cipher.Seal(id, demoCode)
	if err != nil {
		t.Fatal(err)
	}
	second, err := cipher.Seal(id, demoCode)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Equal(first, second) || bytes.Contains(first, []byte(demoCode)) {
		t.Fatal("encrypted envelope must use a fresh nonce and omit plaintext")
	}
	if code, err := cipher.Open(id, first); err != nil || code != demoCode {
		t.Fatal("failed to decrypt authenticated envelope")
	}
	if _, err := cipher.Open(uuid.New(), first); !errors.Is(err, ErrInvalidPayload) {
		t.Fatal("encrypted envelope was accepted for another inventory key")
	}
	first[len(first)-1] ^= 1
	if _, err := cipher.Open(id, first); !errors.Is(err, ErrInvalidPayload) {
		t.Fatal("tampered envelope was accepted")
	}
	if _, err := cipher.Open(id, make([]byte, 32)); !errors.Is(err, ErrInvalidPayload) {
		t.Fatal("legacy inventory marker was accepted as an encrypted envelope")
	}
}

func TestCipherRejectsWrongKeyLength(t *testing.T) {
	if _, err := New(base64.StdEncoding.EncodeToString(make([]byte, 16))); err == nil {
		t.Fatal("expected configuration error for short encryption key")
	}
}
