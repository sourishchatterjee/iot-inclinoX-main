FROM golang:1.25-alpine AS build
WORKDIR /app
COPY go.mod ./
COPY . .
RUN go mod tidy && CGO_ENABLED=0 GOOS=linux go build -o /risk-engine ./cmd/engine

FROM alpine:3.21
WORKDIR /app
RUN apk add --no-cache ca-certificates tzdata
COPY --from=build /risk-engine /app/risk-engine
EXPOSE 8095
CMD ["/app/risk-engine"]

