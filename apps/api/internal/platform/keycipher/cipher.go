package keycipher

import (
	"crypto/aes"
	"crypto/cipher"
	"encoding/base64"
	"errors"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
)

const Env = "ORDER_KEYS_SECRET"

const envelopeVersion byte = 1

const maxCodeBytes = 4096

var ErrInvalidPayload = errors.New("invalid order key payload")

// Cipher authenticates an encrypted code against its immutable inventory UUID.
type Cipher struct {
	aead cipher.AEAD
}

func New(encoded string) (*Cipher, error) {
	secret, err := base64.StdEncoding.Strict().DecodeString(strings.TrimSpace(encoded))
	if err != nil || len(secret) != 32 {
		return nil, errors.New(Env + " must contain a base64-encoded 32-byte key")
	}
	defer clear(secret)
	block, err := aes.NewCipher(secret)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCMWithRandomNonce(block)
	if err != nil {
		return nil, err
	}
	return &Cipher{aead: aead}, nil
}

func (c *Cipher) Seal(keyID uuid.UUID, code string) ([]byte, error) {
	if keyID == uuid.Nil || !validCode(code) {
		return nil, ErrInvalidPayload
	}
	return c.aead.Seal([]byte{envelopeVersion}, nil, []byte(code), keyID[:]), nil
}

func (c *Cipher) Open(keyID uuid.UUID, envelope []byte) (string, error) {
	if keyID == uuid.Nil || len(envelope) <= 1+c.aead.Overhead() ||
		len(envelope) > 1+c.aead.Overhead()+maxCodeBytes || envelope[0] != envelopeVersion {
		return "", ErrInvalidPayload
	}
	plaintext, err := c.aead.Open(nil, nil, envelope[1:], keyID[:])
	if err != nil {
		return "", ErrInvalidPayload
	}
	defer clear(plaintext)
	code := string(plaintext)
	if !validCode(code) {
		return "", ErrInvalidPayload
	}
	return code, nil
}

func validCode(code string) bool {
	return len(code) > 0 && len(code) <= maxCodeBytes && utf8.ValidString(code)
}
