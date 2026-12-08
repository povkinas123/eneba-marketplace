// Package email sends transactional order email through the internal Next.js service.
package email

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

const endpointPath = "/api/internal/email"

type Client struct {
	endpoint string
	secret   []byte
	http     *http.Client
	now      func() time.Time
}

// NewClient expects the private Next.js origin and its dedicated email signing secret.
func NewClient(webOrigin, secret string) (*Client, error) {
	origin, err := url.Parse(webOrigin)
	if err != nil || origin.Hostname() == "" || (origin.Scheme != "https" && origin.Scheme != "http") ||
		origin.User != nil || (origin.Path != "" && origin.Path != "/") ||
		origin.RawQuery != "" || origin.ForceQuery || origin.Fragment != "" {
		return nil, errors.New("internal email service requires a web origin")
	}
	if len(secret) < 32 {
		return nil, errors.New("internal email signing secret must be at least 32 bytes")
	}

	origin.Path = endpointPath
	origin.RawPath = ""
	return &Client{
		endpoint: origin.String(),
		secret:   []byte(secret),
		http: &http.Client{
			Timeout: 10 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
		now: time.Now,
	}, nil
}

// SendOrderDelivered requests delivery once. The receiver uses the order ID to deduplicate Resend sends.
func (c *Client) SendOrderDelivered(ctx context.Context, to, orderID string) error {
	payload := struct {
		Template string `json:"template"`
		To       string `json:"to"`
		OrderID  string `json:"orderId"`
	}{
		Template: "order-delivered",
		To:       to,
		OrderID:  orderID,
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("encode order email: %w", err)
	}

	timestamp := strconv.FormatInt(c.now().Unix(), 10)
	mac := hmac.New(sha256.New, c.secret)
	_, _ = mac.Write([]byte(http.MethodPost + "\n" + endpointPath + "\n" + timestamp + "\n"))
	_, _ = mac.Write(body)

	request, err := http.NewRequestWithContext(ctx, http.MethodPost, c.endpoint, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("create order email request: %w", err)
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Email-Timestamp", timestamp)
	request.Header.Set("X-Email-Signature", "v1="+hex.EncodeToString(mac.Sum(nil)))

	response, err := c.http.Do(request)
	if err != nil {
		return fmt.Errorf("send order email: %w", err)
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusNoContent {
		return fmt.Errorf("internal email service returned status %d", response.StatusCode)
	}
	return nil
}
