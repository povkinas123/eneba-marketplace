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
	if err := flags.Parse(args); err != nil {
		return err
	}
	if flags.NArg() != 0 {
		return fmt.Errorf("unexpected argument %q", flags.Arg(0))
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

	config, err := db.LoadConfig()
	if err != nil {
		return err
	}
	if !isLocalHost(config.ConnConfig.Host) {
		return errors.New("seed requires a loopback PostgreSQL host or local Unix socket")
	}
	for _, fallback := range config.ConnConfig.Fallbacks {
		if !isLocalHost(fallback.Host) {
			return errors.New("seed requires a local PostgreSQL fallback host")
		}
	}

	startupCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	pool, err := db.Open(startupCtx, config)
	cancel()
	if err != nil {
		return err
	}
	defer pool.Close()

	seedCtx, cancel := context.WithTimeout(ctx, time.Minute)
	defer cancel()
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

func isLocalHost(host string) bool {
	if host == "localhost" || filepath.IsAbs(host) {
		return true
	}
	address, err := netip.ParseAddr(host)
	return err == nil && address.Unmap().IsLoopback()
}
