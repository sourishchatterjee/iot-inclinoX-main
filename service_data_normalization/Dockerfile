FROM golang:1.25-alpine AS build

WORKDIR /app

COPY go.mod ./
COPY . .
RUN go mod tidy && CGO_ENABLED=0 GOOS=linux go build -o /datanormalization ./cmd/server

FROM alpine:3.21

WORKDIR /app
COPY --from=build /datanormalization /app/datanormalization

EXPOSE 8090 8443 1883 7001 7002/udp

CMD ["/app/datanormalization"]

