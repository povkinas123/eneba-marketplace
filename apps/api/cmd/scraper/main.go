package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"eneba.local/monorepo/apps/api/internal/devdata/snapshot"
	"eneba.local/monorepo/apps/api/internal/devdata/storefront"
)

const (
	defaultOutput = "../../data/snapshot/catalog.json"
	defaultCache  = "../../.cache/eneba-scraper"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, os.Args[1:]); err != nil && !errors.Is(err, flag.ErrHelp) {
		slog.Error("Scraper failed", "error", err)
		os.Exit(1)
	}
}

func run(ctx context.Context, args []string) error {
	flags := flag.NewFlagSet("scraper", flag.ContinueOnError)
	source := flags.String("source", snapshot.Synthetic, "snapshot source: synthetic or eneba")
	out := flags.String("out", defaultOutput, "output path")
	cache := flags.String("cache-dir", defaultCache, "storefront cache and checkpoint directory")
	authorized := flags.Bool("authorized-live", false, "confirm documented Eneba permission for crawl, storage and redistribution")
	if err := flags.Parse(args); err != nil {
		return err
	}
	if flags.NArg() != 0 {
		return fmt.Errorf("unexpected argument %q", flags.Arg(0))
	}

	switch *source {
	case snapshot.Synthetic:
		if err := ctx.Err(); err != nil {
			return err
		}
		if err := snapshot.Write(*out, snapshot.NewSynthetic()); err != nil {
			return err
		}
	case snapshot.Eneba:
		if !*authorized {
			return errors.New("live Eneba capture requires documented permission and --authorized-live")
		}
		if err := storefront.WriteSnapshot(ctx, *out, *cache); err != nil {
			return err
		}
	default:
		return fmt.Errorf("unknown snapshot source %q", *source)
	}
	slog.Info("Catalog snapshot written", "source", *source, "path", *out)
	return nil
}
