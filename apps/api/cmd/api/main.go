package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"sync"
	"syscall"
	"time"

	"eneba.local/monorepo/apps/api/internal/features/account"
	"eneba.local/monorepo/apps/api/internal/features/cart"
	"eneba.local/monorepo/apps/api/internal/features/catalog"
	"eneba.local/monorepo/apps/api/internal/features/checkout"
	"eneba.local/monorepo/apps/api/internal/features/home"
	"eneba.local/monorepo/apps/api/internal/features/home/blocks/bestsellers"
	"eneba.local/monorepo/apps/api/internal/features/orders"
	"eneba.local/monorepo/apps/api/internal/features/search"
	"eneba.local/monorepo/apps/api/internal/httpapi"
	"eneba.local/monorepo/apps/api/internal/platform/authn"
	"eneba.local/monorepo/apps/api/internal/platform/db"
	"eneba.local/monorepo/apps/api/internal/platform/keycipher"
	"eneba.local/monorepo/apps/api/internal/platform/payments"
)

const defaultOpenAPIPath = "../../packages/api-client/openapi.json"

func main() {
	if err := run(os.Args[1:]); err != nil && !errors.Is(err, flag.ErrHelp) {
		slog.Error("API command failed", "error", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) == 0 {
		return serve()
	}
	if args[0] == "migrate" {
		if len(args) != 2 || args[1] != "up" {
			return errors.New("usage: api migrate up")
		}
		return migrateUp()
	}
	if args[0] != "openapi" {
		return fmt.Errorf("unknown command %q", args[0])
	}

	flags := flag.NewFlagSet("openapi", flag.ContinueOnError)
	output := flags.String("output", defaultOpenAPIPath, "destination for the OpenAPI JSON")
	if err := flags.Parse(args[1:]); err != nil {
		return err
	}
	if flags.NArg() != 0 {
		return fmt.Errorf("unexpected argument %q", flags.Arg(0))
	}
	return exportOpenAPI(*output)
}

func serve() error {
	startedAt := time.Now()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	addr, err := listenAddress(os.Getenv("API_ADDR"), os.Getenv("PORT"))
	if err != nil {
		return err
	}
	cronSecret, err := scheduledMaintenanceSecret(os.Getenv("API_BACKGROUND_MODE"), os.Getenv("CRON_SECRET"))
	if err != nil {
		return err
	}
	verifier, err := authn.New(ctx, authn.LoadConfig())
	if err != nil {
		return err
	}
	var orderCipher *keycipher.Cipher
	if key := os.Getenv(keycipher.Env); key != "" {
		orderCipher, err = keycipher.New(key)
		if err != nil {
			return err
		}
	}
	config, err := db.LoadConfig()
	if err != nil {
		return err
	}
	if err := migrateOnStart(ctx, os.Getenv("MIGRATE_ON_START")); err != nil {
		return err
	}
	startupCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	pool, err := db.Open(startupCtx, config)
	cancel()
	if err != nil {
		return err
	}
	defer pool.Close()

	provider, err := paymentProvider(pool)
	if err != nil {
		return err
	}
	if provider != nil && orderCipher == nil {
		return errors.New("payments require ORDER_KEYS_SECRET")
	}
	sender, err := deliverySender()
	if err != nil {
		return err
	}

	orderStore := orders.NewStore(pool, orderCipher)
	checkoutStore := checkout.NewStore(pool, provider, orderCipher, checkout.Transitions{
		MarkFulfilled: orderStore.MarkFulfilled,
		CancelPlaced:  orderStore.CancelPlaced,
	}, sender)
	checkoutRoutes := httpapi.Checkout{Service: checkoutStore}
	if stripe, ok := provider.(*payments.Stripe); ok {
		checkoutRoutes.StripeWebhook = stripe.WebhookHandler(checkoutStore.ProcessEvent)
	}
	router, _ := httpapi.New(
		home.NewService(pool), catalog.NewStore(pool), search.NewStore(pool), cart.NewStore(pool),
		orderStore,
		httpapi.Authentication{
			VerifyToken:    verifier.Verify,
			ResolveProfile: account.NewStore(pool).ResolveProfile,
		}, checkoutRoutes,
	)
	httpapi.RegisterDeploymentHealth(router, deploymentRevision(), startedAt)
	logger := slog.Default()
	if cronSecret == "" {
		var workers sync.WaitGroup
		workers.Go(func() { bestsellers.RunRefresh(ctx, pool, logger) })
		workers.Go(func() { checkoutStore.Run(ctx, logger) })
		defer func() {
			stop()
			workers.Wait()
		}()
	} else {
		router.Post(maintenancePath, maintenanceHandler(cronSecret, logger,
			maintenanceJob{name: "checkout expiry", timeout: 8 * time.Second, run: func(ctx context.Context) error {
				return checkoutStore.ReconcileExpired(ctx, logger)
			}},
			maintenanceJob{name: "order email", timeout: 8 * time.Second, run: checkoutStore.DispatchDeliveries},
			maintenanceJob{name: "bestsellers", timeout: 10 * time.Second, run: func(ctx context.Context) error {
				return bestsellers.Refresh(ctx, pool)
			}},
		))
	}
	server := &http.Server{
		Addr:              addr,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
	}

	serveError := make(chan error, 1)
	go func() {
		slog.Info("Starting API", "addr", addr)
		serveError <- server.ListenAndServe()
	}()

	select {
	case err := <-serveError:
		return err
	case <-ctx.Done():
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		return server.Shutdown(shutdownCtx)
	}
}

func exportOpenAPI(output string) error {
	_, spec := httpapi.New(nil, nil, nil, nil, nil, httpapi.Authentication{})
	data, err := json.MarshalIndent(spec, "", "  ")
	if err != nil {
		return fmt.Errorf("encode OpenAPI: %w", err)
	}

	temp, err := os.CreateTemp(filepath.Dir(output), ".openapi-*.json")
	if err != nil {
		return fmt.Errorf("create temporary OpenAPI file: %w", err)
	}
	defer func() {
		// The explicit close before renaming reports errors on the success path.
		_ = temp.Close()
		_ = os.Remove(temp.Name())
	}()
	if _, err := temp.Write(append(data, '\n')); err != nil {
		return fmt.Errorf("write OpenAPI: %w", err)
	}
	if err := temp.Chmod(0o644); err != nil {
		return fmt.Errorf("set OpenAPI permissions: %w", err)
	}
	if err := temp.Close(); err != nil {
		return fmt.Errorf("close OpenAPI: %w", err)
	}
	if err := os.Rename(temp.Name(), output); err != nil {
		return fmt.Errorf("publish OpenAPI: %w", err)
	}
	return nil
}
