package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/netip"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"eneba.local/monorepo/apps/api/internal/devdata/seed"
	"eneba.local/monorepo/apps/api/internal/devdata/snapshot"
	"eneba.local/monorepo/apps/api/internal/platform/db"
	"eneba.local/monorepo/apps/api/internal/platform/keycipher"
	"github.com/jackc/pgx/v5/pgxpool"
)

const defaultSnapshotPath = "../../data/snapshot/catalog.json"

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, os.Args[1:]); err != nil && !errors.Is(err, flag.ErrHelp) {
		slog.Error("Seed command failed", "error", err)
		os.Exit(1)
	}
}

func run(ctx context.Context, args []string) error {
	flags := flag.NewFlagSet("seed", flag.ContinueOnError)
	path := flags.String("snapshot", defaultSnapshotPath, "path to the local catalog snapshot")
	accountMode := flags.Bool("account", false, "seed demo orders for a verified local user")
	production := flags.Bool("production", false, "seed the committed synthetic snapshot into an empty Neon catalog")
	if err := flags.Parse(args); err != nil {
		return err
	}
	if flags.NArg() != 0 {
		return fmt.Errorf("unexpected argument %q", flags.Arg(0))
	}

	if *production && flags.NFlag() != 1 {
		return errors.New("production seed uses only the committed synthetic snapshot and cannot seed account fixtures")
	}
	config, err := loadSeedConfig(*production)
	if err != nil {
		return err
	}

	email := strings.TrimSpace(os.Getenv("ACCOUNT_FIXTURE_EMAIL"))
	if *accountMode && email == "" {
		return errors.New("account fixtures require ACCOUNT_FIXTURE_EMAIL")
	}
	cipher, err := keycipher.New(os.Getenv(keycipher.Env))
	if err != nil {
		return err
	}
	var data snapshot.Snapshot
	if !*accountMode {
		data, err = snapshot.Read(*path)
		if err != nil {
			return err
		}
	}

	connectTimeout, seedTimeout := 5*time.Second, time.Minute
	if *production {
		// The catalog loader makes many sequential queries against the remote database.
		connectTimeout, seedTimeout = 15*time.Second, 20*time.Minute
	}
	startupCtx, cancel := context.WithTimeout(ctx, connectTimeout)
	pool, err := db.Open(startupCtx, config)
	cancel()
	if err != nil {
		return err
	}
	defer pool.Close()

	seedCtx, cancel := context.WithTimeout(ctx, seedTimeout)
	defer cancel()
	if *production {
		if err := seed.ApplyProduction(seedCtx, pool, data, cipher); err != nil {
			return err
		}
		slog.Info("Production synthetic catalog seed complete", "products", len(data.Products))
		return nil
	}
	if *accountMode {
		if err := seed.ApplyAccount(seedCtx, pool, email, cipher); err != nil {
			return err
		}
		slog.Info("Local account fixtures complete")
		return nil
	}
	if err := seed.Apply(seedCtx, pool, data, cipher); err != nil {
		return err
	}
	slog.Info("Local PostgreSQL seed complete", "products", len(data.Products), "home_blocks", len(data.HomeBlocks), "banners", len(data.Banners))
	return nil
}

func loadSeedConfig(production bool) (*pgxpool.Config, error) {
	if production {
		config, err := db.LoadDirectConfig()
		if err != nil {
			return nil, err
		}
		host := strings.ToLower(config.ConnConfig.Host)
		if !strings.HasPrefix(host, "ep-") || !strings.HasSuffix(host, ".neon.tech") ||
			config.ConnConfig.TLSConfig == nil || len(config.ConnConfig.Fallbacks) != 0 {
			return nil, errors.New("production seed requires one direct Neon host in DATABASE_DIRECT_URL with TLS required")
		}
		return config, nil
	}
	config, err := db.LoadConfig()
	if err != nil {
		return nil, err
	}
	if !isLocalHost(config.ConnConfig.Host) {
		return nil, errors.New("seed requires a loopback PostgreSQL host or local Unix socket")
	}
	for _, fallback := range config.ConnConfig.Fallbacks {
		if !isLocalHost(fallback.Host) {
			return nil, errors.New("seed requires a local PostgreSQL fallback host")
		}
	}
	return config, nil
}

func isLocalHost(host string) bool {
	if host == "localhost" || filepath.IsAbs(host) {
		return true
	}
	address, err := netip.ParseAddr(host)
	return err == nil && address.Unmap().IsLoopback()
}
