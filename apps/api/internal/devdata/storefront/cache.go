package storefront

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"eneba.local/monorepo/apps/api/internal/devdata/snapshot"
	"golang.org/x/sys/unix"
)

const cacheVersion = "1|en-LT|EUR"

type checkpoint struct {
	StartedAt  time.Time
	RetryAfter time.Time
}

type cache struct {
	dir  string
	run  checkpoint
	lock *os.File
}

func openCache(dir string) (*cache, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	lock, err := os.OpenFile(filepath.Join(dir, ".lock"), os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	if err := unix.Flock(int(lock.Fd()), unix.LOCK_EX|unix.LOCK_NB); err != nil {
		_ = lock.Close()
		return nil, fmt.Errorf("lock storefront cache: %w", err)
	}

	value := &cache{dir: dir, lock: lock}
	if err := value.loadCheckpoint(); err != nil {
		value.close()
		return nil, err
	}
	return value, nil
}

func (c *cache) close() { _ = c.lock.Close() }

func (c *cache) loadCheckpoint() error {
	path := filepath.Join(c.dir, "checkpoint.json")
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		c.run.StartedAt = time.Now().UTC().Truncate(time.Second)
		return snapshot.WriteJSON(path, c.run)
	}
	if err != nil {
		return err
	}
	if err := json.Unmarshal(data, &c.run); err != nil || c.run.StartedAt.IsZero() {
		return errors.New("invalid cache checkpoint; use a new cache directory to start a new capture")
	}
	if time.Now().Before(c.run.RetryAfter) {
		return fmt.Errorf("storefront paused this capture until %s", c.run.RetryAfter.Local().Format(time.RFC3339))
	}
	return nil
}

func (c *cache) pauseUntil(retry time.Time) error {
	c.run.RetryAfter = retry
	return snapshot.WriteJSON(filepath.Join(c.dir, "checkpoint.json"), c.run)
}

func (c *cache) pagePath(canonical string) string {
	digest := sha256.Sum256([]byte(cacheVersion + "|" + canonical))
	return filepath.Join(c.dir, hex.EncodeToString(digest[:])+".json")
}
