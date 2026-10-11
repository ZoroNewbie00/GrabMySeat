# syntax=docker/dockerfile:1
FROM golang:1.24-alpine AS builder

WORKDIR /app

RUN apk add --no-cache git ca-certificates tzdata

COPY go.mod go.sum ./
RUN go mod download

COPY . .

RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /app/api ./cmd/api

FROM alpine:3.20

RUN apk add --no-cache ca-certificates tzdata wget \
    && addgroup -g 10001 -S appuser \
    && adduser -u 10001 -S appuser -G appuser

WORKDIR /app

COPY --from=builder /app/api /app/api

USER 10001:10001

EXPOSE 8080

ENTRYPOINT ["/app/api"]
