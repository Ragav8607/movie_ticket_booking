# 🎬 Movie Ticket Booking Platform

A production-grade, scalable backend monorepo for a movie ticket booking platform similar to BookMyShow — built with NestJS, TypeScript, PostgreSQL, Redis, Kafka, and OpenSearch.

---

## 📐 Architecture

```
                         ┌─────────────────────────────────────────────────────┐
                         │                 API Gateway :3000                    │
                         │    (JWT Auth · Rate Limiting · Helmet · CORS)        │
                         └────────────────────┬────────────────────────────────┘
                                              │
          ┌───────────────────────────────────┼────────────────────────────────────┐
          │               │           │       │        │           │               │
     Auth:3001      User:3002   Movie:3003  Theater  Show:3005 Inventory:3006   ...
                                            :3004                (Redis Locks)

     Payment:3008  Booking:3007  Notification:3009  WebSocket:3010  Search:3011  Analytics:3012
          │              │               │                │
          └──────────────┴───────────────┴────────────────┴──── Kafka (Event Bus)
                                                                      │
                                              ┌───────────────────────┤
                                           Notification         Analytics
                                           Consumer             Consumer

     Infrastructure:  PostgreSQL · Redis · Kafka · Zookeeper · OpenSearch
```

---

## 🧱 Tech Stack

| Layer | Technology |
|---|---|
| Language | TypeScript |
| Framework | NestJS |
| Database | PostgreSQL + Prisma ORM |
| Cache & Locking | Redis (ioredis) |
| Message Bus | Apache Kafka (KafkaJS) |
| Realtime | Socket.IO + Redis Pub/Sub |
| Search | OpenSearch |
| Auth | JWT + bcrypt |
| Gateway | Express + http-proxy-middleware |
| Docs | Swagger / OpenAPI |
| Infrastructure | Docker + Docker Compose |
| Monorepo | Turborepo |
| Testing | Jest |

---

## 📦 Repository Structure

```
movie-ticket-booking/
├── apps/
│   ├── api-gateway/          # Express reverse proxy (port 3000)
│   ├── auth-service/         # JWT auth, OTP, refresh tokens (port 3001)
│   ├── user-service/         # User profiles, booking history (port 3002)
│   ├── movie-service/        # Movie catalog + cast (port 3003)
│   ├── theater-service/      # Theaters, screens, seats (port 3004)
│   ├── show-service/         # Show scheduling + dynamic pricing (port 3005)
│   ├── inventory-service/    # ⭐ Redis seat locking (port 3006)
│   ├── booking-service/      # Booking lifecycle + idempotency (port 3007)
│   ├── payment-service/      # Razorpay + Stripe + webhooks (port 3008)
│   ├── notification-service/ # Kafka consumer → Email/SMS/Push (port 3009)
│   ├── websocket-service/    # Socket.IO + Redis Pub/Sub (port 3010)
│   ├── search-service/       # OpenSearch movies & theaters (port 3011)
│   └── analytics-service/    # Kafka consumer → Revenue/Occupancy (port 3012)
│
├── packages/
│   ├── database/             # Prisma schema + client
│   ├── redis/                # RedisService + atomic locking helpers
│   ├── kafka/                # KafkaProducerService + KafkaConsumerService
│   ├── common/               # Guards, filters, interceptors, decorators
│   ├── types/                # Shared TypeScript enums and interfaces
│   └── config/               # Joi validation schemas
│
├── scripts/
│   ├── setup.sh              # One-click setup script
│   └── init.sql              # PostgreSQL init
│
├── docker-compose.yml        # Full infrastructure + all services
├── turbo.json                # Turborepo build pipeline
├── package.json              # Root workspace
└── tsconfig.json             # Root TypeScript config
```

---

## 🚀 Quick Start

### Prerequisites

- Node.js >= 20
- Docker + Docker Compose
- npm >= 10

### Option 1 — Automated Setup

```bash
git clone <repo-url> movie-ticket-booking
cd movie-ticket-booking
chmod +x scripts/setup.sh
./scripts/setup.sh
```

### Option 2 — Manual Setup

```bash
# 1. Clone and install
git clone <repo-url> movie-ticket-booking
cd movie-ticket-booking
cp .env.example .env
npm install

# 2. Start infrastructure only
docker-compose up -d postgres redis zookeeper kafka opensearch

# 3. Generate Prisma client and run migrations
npm run db:generate
npm run db:migrate

# 4. Start all services
npm run dev
```

### Option 3 — Full Docker

```bash
cp .env.example .env
# Edit .env with your secrets
docker-compose up --build
```

---

## 🌐 Service Ports

| Service | Port | Swagger |
|---|---|---|
| API Gateway | 3000 | http://localhost:3000/docs |
| Auth Service | 3001 | http://localhost:3001/docs |
| User Service | 3002 | http://localhost:3002/docs |
| Movie Service | 3003 | http://localhost:3003/docs |
| Theater Service | 3004 | http://localhost:3004/docs |
| Show Service | 3005 | http://localhost:3005/docs |
| Inventory Service | 3006 | http://localhost:3006/docs |
| Booking Service | 3007 | http://localhost:3007/docs |
| Payment Service | 3008 | http://localhost:3008/docs |
| Notification Service | 3009 | - |
| WebSocket Service | 3010 | ws://localhost:3010/seats |
| Search Service | 3011 | http://localhost:3011/docs |
| Analytics Service | 3012 | http://localhost:3012/docs |
| Kafka UI | 8080 | http://localhost:8080 |
| OpenSearch Dashboards | 5601 | http://localhost:5601 |

---

## 🔐 Authentication Flow

```
POST /api/v1/auth/signup    → { accessToken, refreshToken, expiresIn }
POST /api/v1/auth/login     → { accessToken, refreshToken, expiresIn }
POST /api/v1/auth/refresh   → { accessToken, refreshToken, expiresIn }
POST /api/v1/auth/logout    → 200 OK
POST /api/v1/auth/send-otp  → { message }
POST /api/v1/auth/verify-otp → { verified: true }
```

Use `Authorization: Bearer <accessToken>` for all protected endpoints.

---

## 🎫 Booking Flow (Critical Path)

```
1. GET  /api/v1/inventory/availability/:showId   → Available seats
2. POST /api/v1/inventory/lock                   → Lock seats (Redis SET NX EX)
   Response: { lockToken, lockedSeats, expiresAt, ttl }

3. POST /api/v1/bookings                         → Create booking
   Headers: X-Idempotency-Key: <uuid>
   Body: { showId, seatIds, lockToken, idempotencyKey }
   Response: { bookingId, grandTotal, expiresAt }

4. POST /api/v1/payments/razorpay/create-order   → Create payment order
   Response: { orderId, amount, keyId }

5. [Client completes Razorpay checkout]

6. POST /api/v1/payments/razorpay/verify         → Verify signature (server-side)
   Body: { razorpayOrderId, razorpayPaymentId, razorpaySignature }
   → Booking confirmed, seats locked permanently, Kafka events fired

7. WebSocket: ws://localhost:3010/seats          → Receive live seat updates
   emit('join-show', { showId })
   on('seat-update', ({ showId, seatIds, status }) => ...)
```

---

## 🔒 Distributed Seat Locking (Redis)

The inventory service implements atomic seat locking using `SET key value NX EX ttl`:

```typescript
// Lock: atomic, expires in 600s, fails if already locked
await redis.set(`seat:lock:${showId}:${seatId}`, lockToken, 'EX', 600, 'NX');

// Release: Lua script ensures only the owner can release
const luaScript = `
  if redis.call("GET", KEYS[1]) == ARGV[1] then
    return redis.call("DEL", KEYS[1])
  else
    return 0
  end
`;

// Rollback: if ANY seat fails to lock, ALL acquired locks are released
```

Key guarantees:
- **Atomicity**: `SET NX EX` is a single atomic Redis operation
- **TTL**: Locks auto-expire after 600 seconds (configurable)
- **Ownership**: Only the token holder can release their lock
- **Rollback**: Partial lock failure rolls back all acquired locks

---

## 💳 Payment Security

```
❌ NEVER trust frontend payment success
✅ ALWAYS verify server-side signature

Razorpay:  HMAC-SHA256(orderId + "|" + paymentId, keySecret)
Stripe:    Webhook signature verified via STRIPE_WEBHOOK_SECRET
```

---

## 📡 WebSocket Events

Connect to `ws://localhost:3010/seats` (Socket.IO namespace `/seats`):

```javascript
const socket = io('http://localhost:3010/seats');

// Join a show room
socket.emit('join-show', { showId: 'show-abc' });

// Receive live seat updates
socket.on('seat-update', ({ showId, seatIds, status }) => {
  // status: 'LOCKED' | 'AVAILABLE' | 'BOOKED'
  updateSeatUI(seatIds, status);
});

// Track booking status
socket.emit('join-booking', { bookingId: 'booking-xyz' });
socket.on('booking-update', ({ bookingId, status }) => { ... });
socket.on('payment-update', ({ bookingId, paymentStatus }) => { ... });

// Countdown keepalive
socket.emit('ping');
socket.on('pong', ({ timestamp }) => { ... });
```

---

## 🔍 Search API

```bash
# Full-text movie search with fuzzy matching
GET /api/v1/search/movies?q=inception&genre=Thriller&language=English

# Theater search with geo-location
GET /api/v1/search/theaters?q=PVR&city=Mumbai&lat=19.076&lng=72.877

# Autocomplete (max 8 results)
GET /api/v1/search/autocomplete?q=inc&type=movie
```

---

## 📊 Analytics API (Admin only)

```bash
# Revenue report
GET /api/v1/analytics/revenue?startDate=2024-01-01&endDate=2024-12-31

# Occupancy report
GET /api/v1/analytics/occupancy?showId=show-abc

# Conversion funnel
GET /api/v1/analytics/conversion?startDate=2024-01-01&endDate=2024-01-31
```

---

## 🧪 Testing

```bash
# Run all unit tests
npm run test

# Run tests for a specific service
npm run test --workspace=apps/auth-service
npm run test --workspace=apps/inventory-service

# Run e2e tests
npm run test:e2e

# Test coverage
npm run test -- --coverage
```

---

## 📋 Kafka Topics & Events

| Topic | Events |
|---|---|
| `booking-events` | booking.created, booking.confirmed, booking.cancelled, booking.failed |
| `payment-events` | payment.initiated, payment.completed, payment.failed, payment.refunded |
| `notification-events` | notification.send |
| `analytics-events` | Custom analytics events |
| `seat-events` | seat.locked, seat.released, seat.booked |

---

## 🗄️ Database Schema

Key models in `packages/database/prisma/schema.prisma`:

- **User** → RefreshToken, Booking, FavoriteMovie, DeviceToken, Notification
- **Movie** → CastMember, Show, FavoriteMovie
- **Theater** → Screen → Seat
- **Show** → ShowSeat, Booking (links Movie + Screen)
- **Booking** → BookingSeat, Payment (links User + Show)
- **AnalyticsEvent** → raw event store

---

## 👥 Team Ownership

| Developer | Services |
|---|---|
| **Person 1** | auth-service, user-service, movie-service, theater-service |
| **Person 2** | inventory-service, booking-service, payment-service, show-service |
| **Person 3** | api-gateway, websocket-service, notification-service, search-service, analytics-service |

---

## ⚙️ Environment Variables

Copy `.env.example` to `.env` and configure:

```bash
cp .env.example .env
```

Critical variables to set:
```env
JWT_SECRET=<min-32-chars-random-string>
JWT_REFRESH_SECRET=<min-32-chars-random-string>
RAZORPAY_KEY_ID=rzp_live_xxx
RAZORPAY_KEY_SECRET=xxx
STRIPE_SECRET_KEY=sk_live_xxx
STRIPE_WEBHOOK_SECRET=whsec_xxx
SMTP_HOST=smtp.gmail.com
SMTP_USER=your@email.com
SMTP_PASS=your-app-password
```

---

## 🐳 Docker Commands

```bash
# Start all infrastructure + services
docker-compose up -d

# Start infrastructure only (dev mode)
docker-compose up -d postgres redis zookeeper kafka opensearch

# View logs
docker-compose logs -f api-gateway
docker-compose logs -f inventory-service

# Stop everything
docker-compose down

# Rebuild a single service
docker-compose build inventory-service && docker-compose up -d inventory-service

# View Kafka topics
docker exec mtb-kafka kafka-topics --list --bootstrap-server localhost:9092
```

---

## 🔧 Database Commands

```bash
# Generate Prisma client
npm run db:generate

# Create + apply migration
npm run db:migrate

# Push schema without migration (dev)
npm run db:push

# Open Prisma Studio
npm run db:studio
```

---

## 🚀 Production Recommendations

1. **Redis Cluster**: Use Redis Cluster or Redis Sentinel for HA
2. **Kafka Replication**: Set `KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR=3` in production
3. **Database**: Use connection pooling (PgBouncer) for PostgreSQL
4. **Secrets**: Use AWS Secrets Manager / Vault instead of `.env` files
5. **Rate Limiting**: Tune `RATE_LIMIT_MAX_REQUESTS` per service
6. **Seat Lock TTL**: Adjust `SEAT_LOCK_TTL_SECONDS` based on payment SLA
7. **Horizontal Scaling**: All services are stateless — scale with K8s HPA
8. **JWT Expiry**: Keep `JWT_EXPIRES_IN=15m` short; use refresh tokens
9. **OpenSearch**: Use dedicated master nodes in production
10. **Idempotency**: Always send `X-Idempotency-Key` header for booking/payment

---

## 📝 Sample cURL Requests

```bash
# Signup
curl -X POST http://localhost:3000/api/v1/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","firstName":"John","lastName":"Doe","password":"SecurePass123!"}'

# Login
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"SecurePass123!"}'

# Get movies
curl http://localhost:3000/api/v1/movies?page=1&limit=10

# Check seat availability
curl http://localhost:3000/api/v1/inventory/availability/show-id-here

# Lock seats
curl -X POST http://localhost:3000/api/v1/inventory/lock \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"showId":"show-1","seatIds":["seat-1","seat-2"]}'

# Create booking
curl -X POST http://localhost:3000/api/v1/bookings \
  -H "Authorization: Bearer <token>" \
  -H "X-Idempotency-Key: $(uuidgen)" \
  -H "Content-Type: application/json" \
  -d '{"showId":"show-1","seatIds":["seat-1","seat-2"],"lockToken":"user-id:lock-token","idempotencyKey":"unique-key"}'

# Search movies
curl "http://localhost:3000/api/v1/search/movies?q=avengers&genre=Action"

# Health check
curl http://localhost:3000/health
```

---

## 📄 License

MIT
