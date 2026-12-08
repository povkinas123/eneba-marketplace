package main

import (
	"errors"
	"net/netip"
	"net/url"
	"os"

	"eneba.local/monorepo/apps/api/internal/features/checkout"
	"eneba.local/monorepo/apps/api/internal/platform/email"
	"eneba.local/monorepo/apps/api/internal/platform/payments"
	"github.com/jackc/pgx/v5/pgxpool"
)

func paymentProvider(pool *pgxpool.Pool) (payments.PaymentProvider, error) {
	switch os.Getenv("PAYMENT_PROVIDER") {
	case "":
		return nil, nil
	case payments.FakeName:
		if !loopbackOrigin(os.Getenv("SITE_ORIGIN")) {
			return nil, errors.New("fake payments require an explicit loopback SITE_ORIGIN")
		}
		return payments.NewPersistentFake(pool), nil
	case payments.StripeName:
		return payments.NewStripe(os.Getenv("STRIPE_SECRET_KEY"), os.Getenv("STRIPE_WEBHOOK_SECRET"))
	default:
		return nil, errors.New("PAYMENT_PROVIDER must be fake or stripe")
	}
}

func loopbackOrigin(rawOrigin string) bool {
	site, err := url.Parse(rawOrigin)
	if err != nil || (site.Scheme != "http" && site.Scheme != "https") || site.User != nil ||
		(site.Path != "" && site.Path != "/") || site.RawQuery != "" || site.ForceQuery || site.Fragment != "" {
		return false
	}
	if site.Hostname() == "localhost" {
		return true
	}
	ip, err := netip.ParseAddr(site.Hostname())
	return err == nil && ip.Unmap().IsLoopback()
}

func deliverySender() (checkout.DeliverySender, error) {
	origin, secret := os.Getenv("WEB_INTERNAL_ORIGIN"), os.Getenv("EMAIL_HMAC_SECRET")
	if origin == "" || secret == "" {
		return nil, nil
	}
	return email.NewClient(origin, secret)
}
