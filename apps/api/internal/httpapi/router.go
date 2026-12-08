package httpapi

import (
	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humachi"
	"github.com/go-chi/chi/v5"
)

// New registers the routes and returns their OpenAPI contract.
func New(home homeService, catalog catalogService, search searchService, cart cartService, orders orderService, auth Authentication) (*chi.Mux, *huma.OpenAPI) {
	router := chi.NewRouter()
	config := huma.DefaultConfig("Eneba API", "1.0.0")
	config.OpenAPIPath = ""
	config.DocsPath = ""
	config.SchemasPath = ""
	config.CreateHooks = nil
	config.Components.SecuritySchemes = map[string]*huma.SecurityScheme{
		bearerSecurity: {Type: "http", Scheme: "bearer", BearerFormat: "JWT"},
	}
	api := humachi.New(router, config)
	registerHealth(api)
	registerHome(api, home)
	registerCatalog(api, catalog)
	registerSearch(api, catalog, search)
	registerCart(api, cart, auth)
	registerOrders(api, orders, auth)
	return router, api.OpenAPI()
}
