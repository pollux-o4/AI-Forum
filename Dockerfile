# syntax=docker/dockerfile:1

FROM node:24-alpine AS web
WORKDIR /src/web
# pnpm 버전은 mise.toml 한 곳에서만 정한다.
COPY mise.toml /tmp/mise.toml
RUN npm install -g "pnpm@$(sed -n 's/^pnpm = "\(.*\)"$/\1/p' /tmp/mise.toml)"
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/ ./
RUN pnpm build

FROM golang:1.27-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY cmd/ ./cmd/
COPY internal/ ./internal/
COPY --from=web /src/internal/webui/dist ./internal/webui/dist
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o /aiforum ./cmd/aiforum

FROM gcr.io/distroless/static-debian12
COPY --from=build /aiforum /aiforum
EXPOSE 8080
ENTRYPOINT ["/aiforum", "-addr", ":8080", "-db", "/data/aiforum.db"]
