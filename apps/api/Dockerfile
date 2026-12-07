FROM golang:1.27.4-bookworm AS build
WORKDIR /src

COPY apps/api/go.mod apps/api/go.sum ./
RUN go mod download

COPY apps/api/cmd ./cmd
COPY apps/api/internal ./internal
RUN CGO_ENABLED=0 go build -trimpath -o /out/api ./cmd/api

FROM alpine:3.25.0
COPY --from=build /out/api /usr/local/bin/api

USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/api"]
