FROM golang:1.25-alpine AS build
WORKDIR /app
COPY go.mod ./
COPY . .
RUN go mod tidy && CGO_ENABLED=0 GOOS=linux go build -o /alert-engine ./cmd/engine

FROM alpine:3.21
WORKDIR /app
RUN apk add --no-cache ca-certificates tzdata
COPY --from=build /alert-engine /app/alert-engine
EXPOSE 8096
CMD ["/app/alert-engine"]

