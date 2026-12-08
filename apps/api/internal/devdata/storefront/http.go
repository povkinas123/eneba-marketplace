package storefront

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/temoto/robotstxt"
)

const (
	userAgent        = "CatalogSnapshot/1.0"
	requestInterval  = time.Second
	maxResponseBytes = 8 << 20
	maxRobotsBytes   = 512 << 10
)

type fetcher struct {
	origin    *url.URL
	http      *http.Client
	cache     *cache
	robots    *robotstxt.RobotsData
	interval  time.Duration
	nextStart time.Time
}

func (f *fetcher) loadRobots(ctx context.Context) error {
	body, err := f.fetch(ctx, "/robots.txt", maxRobotsBytes)
	if err != nil {
		return fmt.Errorf("load robots.txt: %w", err)
	}
	f.robots, err = robotstxt.FromBytes(body)
	if err != nil {
		return fmt.Errorf("parse robots.txt: %w", err)
	}
	previousInterval := f.interval
	f.interval = max(f.interval, f.robots.FindGroup(userAgent).CrawlDelay)
	f.nextStart = f.nextStart.Add(f.interval - previousInterval)
	return nil
}

func (f *fetcher) allowed(target *url.URL) error {
	if f.robots == nil {
		if target.Path == "/robots.txt" && target.RawQuery == "" {
			return nil
		}
		return fmt.Errorf("robots.txt is required before requesting %s", target.RequestURI())
	}
	if !f.robots.TestAgent(target.RequestURI(), userAgent) {
		return fmt.Errorf("robots.txt disallows %s", target.RequestURI())
	}
	return nil
}

func (f *fetcher) scopedURL(target *url.URL) bool {
	return target.Scheme == f.origin.Scheme && target.Host == f.origin.Host &&
		target.User == nil && target.Fragment == "" && target.RawPath == "" && target.Opaque == ""
}

func (f *fetcher) fetch(ctx context.Context, route string, limit int64) ([]byte, error) {
	target, err := f.origin.Parse(route)
	if err != nil || !f.scopedURL(target) {
		return nil, fmt.Errorf("invalid storefront URL: %q", route)
	}
	for redirects := 0; redirects < 5; redirects++ {
		if err := f.allowed(target); err != nil {
			return nil, err
		}
		body, next, err := f.fetchTarget(ctx, target, limit)
		if err != nil || next == nil {
			return body, err
		}
		if !f.scopedURL(next) || strings.TrimSuffix(next.Path, "/") != strings.TrimSuffix(target.Path, "/") ||
			next.RawQuery != target.RawQuery {
			return nil, fmt.Errorf("storefront redirect left the requested route %s", route)
		}
		target = next
	}
	return nil, fmt.Errorf("too many redirects for %s", route)
}

func (f *fetcher) fetchTarget(ctx context.Context, target *url.URL, limit int64) ([]byte, *url.URL, error) {
	for attempt := 0; ; attempt++ {
		if err := waitUntil(ctx, f.nextStart); err != nil {
			return nil, nil, err
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, target.String(), nil)
		if err != nil {
			return nil, nil, err
		}
		req.Header.Set("User-Agent", userAgent)
		req.Header.Set("Accept-Language", "en")
		accept := "text/html"
		if target.Path == "/robots.txt" {
			accept = "text/plain"
		}
		req.Header.Set("Accept", accept)
		f.nextStart = time.Now().Add(f.interval)
		res, err := f.http.Do(req)
		if err != nil {
			if attempt >= 2 || ctx.Err() != nil {
				return nil, nil, fmt.Errorf("fetch %s: %w", target.RequestURI(), err)
			}
			f.deferRetry(attempt, time.Time{})
			continue
		}
		retry := retryAfter(res.Header.Get("Retry-After"), time.Now())
		switch {
		case res.StatusCode == http.StatusTooManyRequests:
			_ = res.Body.Close()
			if retry.IsZero() {
				retry = time.Now().Add(time.Minute)
			}
			return nil, nil, f.pause(target, res.StatusCode, retry)
		case strings.EqualFold(res.Header.Get("CF-Mitigated"), "challenge"),
			res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusForbidden:
			_ = res.Body.Close()
			return nil, nil, f.pause(target, res.StatusCode, retry)
		case res.StatusCode >= 500 && attempt < 2:
			_ = res.Body.Close()
			if retry.After(time.Now().Add(time.Minute)) {
				return nil, nil, f.pause(target, res.StatusCode, retry)
			}
			f.deferRetry(attempt, retry)
		case isRedirect(res.StatusCode):
			next, err := res.Location()
			_ = res.Body.Close()
			if retry.After(time.Now().Add(time.Minute)) {
				return nil, nil, f.pause(target, res.StatusCode, retry)
			}
			if retry.After(f.nextStart) {
				f.nextStart = retry
			}
			return nil, next, err
		case res.StatusCode == http.StatusOK:
			body, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
			_ = res.Body.Close()
			if err == nil && int64(len(body)) > limit {
				err = fmt.Errorf("response exceeded %d bytes", limit)
			}
			return body, nil, err
		default:
			_ = res.Body.Close()
			return nil, nil, f.pause(target, res.StatusCode, retry)
		}
	}
}

func (f *fetcher) deferRetry(attempt int, retry time.Time) {
	backoff := time.Now().Add(time.Second << (attempt + 1))
	if retry.After(backoff) {
		backoff = retry
	}
	if backoff.After(f.nextStart) {
		f.nextStart = backoff
	}
}

func (f *fetcher) pause(target *url.URL, status int, retry time.Time) error {
	if retry.After(time.Now()) {
		if err := f.cache.pauseUntil(retry); err != nil {
			return fmt.Errorf("%s returned HTTP %d and the retry deadline could not be saved: %w", target.RequestURI(), status, err)
		}
		return fmt.Errorf("%s returned HTTP %d; resume after %s", target.RequestURI(), status, retry.Local().Format(time.RFC3339))
	}
	return fmt.Errorf("%s returned HTTP %d or an access challenge", target.RequestURI(), status)
}

func isRedirect(status int) bool {
	switch status {
	case http.StatusMovedPermanently, http.StatusFound, http.StatusSeeOther, http.StatusTemporaryRedirect, http.StatusPermanentRedirect:
		return true
	default:
		return false
	}
}

func retryAfter(header string, now time.Time) time.Time {
	if seconds, err := strconv.ParseUint(header, 10, 31); err == nil {
		return now.Add(time.Duration(seconds) * time.Second)
	}
	if date, err := http.ParseTime(header); err == nil {
		return date
	}
	return time.Time{}
}

func waitUntil(ctx context.Context, deadline time.Time) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if remaining := time.Until(deadline); remaining > 0 {
		timer := time.NewTimer(remaining)
		defer timer.Stop()
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-timer.C:
		}
	}
	return nil
}
