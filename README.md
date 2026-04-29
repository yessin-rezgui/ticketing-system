# Distributed Ticketing System

A full-stack distributed ticketing platform with real-time seat availability, blockchain-backed audit logs, and QR-code-based ticket validation. Built with Node.js/Express, Angular, PostgreSQL, Socket.IO, and an Ethereum test node (Ganache).

---

## Table of Contents

- [Tech Stack](#tech-stack)
- [Architecture Overview](#architecture-overview)
- [Prerequisites](#prerequisites)
- [Quick Start](#quick-start)
- [Default Credentials](#default-credentials)
- [API Endpoints](#api-endpoints)
- [Testing Scenarios](#testing-scenarios)
- [Blockchain Logs](#blockchain-logs)
- [Admin Usage](#admin-usage)
- [Environment Variables](#environment-variables)

---

## Tech Stack

| Layer        | Technology                                      |
|--------------|-------------------------------------------------|
| Frontend     | Angular 17, Socket.IO client, nginx             |
| Backend      | Node.js 18, Express 4, Socket.IO, node-cron     |
| Database     | PostgreSQL 15                                   |
| Blockchain   | Ganache (Ethereum test node), Web3.js, Solidity |
| Auth         | JSON Web Tokens (JWT), bcryptjs                 |
| QR Codes     | `qrcode` npm package                            |
| Containers   | Docker, Docker Compose                          |

---

## Architecture Overview

```
┌─────────────────────────────────────────────────┐
│                  Docker Network                  │
│                                                  │
│  Browser ──► nginx:80 ──► Angular SPA            │
│                                │                 │
│                         HTTP/WebSocket           │
│                                │                 │
│                     Express API :3000            │
│                      /    |    \                 │
│              PostgreSQL  Ganache  Socket.IO       │
│               :5432      :8545    (rooms)        │
└─────────────────────────────────────────────────┘
```

- **Angular SPA** is served by nginx and communicates with the backend over HTTP and WebSocket.
- **Express API** handles all business logic: authentication, event/seat management, ticket purchasing, and QR validation.
- **PostgreSQL** stores all persistent data. Row-level locking (`SELECT … FOR UPDATE`) prevents double-booking.
- **Ganache** runs a local Ethereum chain. The backend deploys a `TicketLogger` Solidity contract on startup and records every `SOLD` and `USED` ticket action as an immutable on-chain transaction.
- **Socket.IO** broadcasts seat status changes in real time to all clients watching the same event page.
- **node-cron** runs a minute-by-minute job that expires `VALID` tickets once their event's `end_time` has passed.

---

## Prerequisites

- [Docker](https://docs.docker.com/get-docker/) ≥ 24
- [Docker Compose](https://docs.docker.com/compose/install/) ≥ 2.20 (included with Docker Desktop)

No local Node.js, Angular CLI, or PostgreSQL installation is required.

---

## Quick Start

```bash
# 1. Clone the repository
git clone https://github.com/yessin-rezgui/ticketing-system.git
cd ticketing-system

# 2. Build and start all services
docker compose up --build

# 3. Open the app
# Frontend:  http://localhost:4200
# Backend:   http://localhost:3000
# Ganache:   http://localhost:8545
# Postgres:  localhost:5432
```

The first run pulls images and builds Docker images; subsequent starts are faster. When PostgreSQL becomes healthy, the backend starts automatically and deploys the `TicketLogger` smart contract to Ganache.

To stop all services:

```bash
docker compose down
```

To stop and remove all data volumes:

```bash
docker compose down -v
```

---

## Default Credentials

### Admin

| Field    | Value      |
|----------|------------|
| Username | `admin`    |
| Password | `admin123` |

The admin account is seeded automatically by `backend/migrations/init.sql`.

### Regular Users

Register a new account at `http://localhost:4200` using the **Register** page. Registered users receive the `USER` role and can browse events, purchase seats, and view their tickets.

---

## API Endpoints

All endpoints are prefixed with `/api`. Protected routes require a `Bearer <token>` `Authorization` header.

### Authentication

| Method | Path                  | Auth     | Description                         |
|--------|-----------------------|----------|-------------------------------------|
| POST   | `/api/auth/register`  | None     | Register a new user, returns JWT    |
| POST   | `/api/auth/login`     | None     | Log in, returns JWT                 |

**Register / Login body:**
```json
{ "username": "alice", "password": "secret123" }
```

### Events

| Method | Path               | Auth         | Description                                    |
|--------|--------------------|--------------|------------------------------------------------|
| GET    | `/api/events`      | None         | List all events ordered by start time          |
| POST   | `/api/events`      | Admin JWT    | Create an event and auto-generate seats        |
| DELETE | `/api/events/:id`  | Admin JWT    | Delete an event and all associated seats       |

**Create event body:**
```json
{
  "name": "Rock Concert",
  "start_time": "2025-12-01T20:00:00Z",
  "end_time": "2025-12-01T23:00:00Z",
  "capacity": 100
}
```

### Seats

| Method | Path                  | Auth | Description                          |
|--------|-----------------------|------|--------------------------------------|
| GET    | `/api/seats/:eventId` | None | List all seats for an event          |

Each seat has a `status` of `AVAILABLE`, `SOLD`, or `RESERVED`.

### Tickets

| Method | Path                        | Auth      | Description                                    |
|--------|-----------------------------|-----------|------------------------------------------------|
| POST   | `/api/tickets/purchase`     | User JWT  | Purchase a seat; returns ticket + QR code      |
| GET    | `/api/tickets/my`           | User JWT  | List the authenticated user's tickets          |
| GET    | `/api/tickets/:id/qr`       | User JWT  | Regenerate the QR code for a ticket            |
| POST   | `/api/tickets/:id/validate` | Any JWT   | Validate (scan) a ticket; marks it as `USED`   |

**Purchase body:**
```json
{ "seatId": 42 }
```

### Blockchain

| Method | Path                              | Auth | Description                               |
|--------|-----------------------------------|------|-------------------------------------------|
| GET    | `/api/blockchain/logs/:ticketId`  | None | Fetch on-chain log entries for a ticket   |

### Health

| Method | Path      | Auth | Description               |
|--------|-----------|------|---------------------------|
| GET    | `/health` | None | Returns `{"status":"ok"}` |

---

## Testing Scenarios

### 1. Prevent Double Booking

**Scenario:** Two users try to purchase the same seat at exactly the same time.

**How it works:** The purchase handler wraps everything in a PostgreSQL transaction and opens the seat row with `SELECT … FOR UPDATE`. The first transaction acquires the row lock, marks the seat as `SOLD`, creates the ticket, and commits. The second transaction blocks on the lock; when it finally reads the row it sees `status = 'SOLD'` and returns HTTP 409 `"Seat is not available"`.

**To reproduce:**
```bash
# Run two concurrent purchase requests for seat ID 1
curl -s -X POST http://localhost:3000/api/tickets/purchase \
  -H "Authorization: Bearer <user1_token>" \
  -H "Content-Type: application/json" \
  -d '{"seatId":1}' &

curl -s -X POST http://localhost:3000/api/tickets/purchase \
  -H "Authorization: Bearer <user2_token>" \
  -H "Content-Type: application/json" \
  -d '{"seatId":1}' &

wait
```

One request returns HTTP 201 with the ticket; the other returns HTTP 409.

---

### 2. Real-Time Seat Updates

**Scenario:** A user is on the seat-selection page for an event. Another user purchases a seat. The first user's view updates instantly without a page refresh.

**How it works:** When a purchase completes, the backend calls `io.to('event_<id>').emit('seat_updated', { seatId, seatNumber, status: 'SOLD' })`. All Angular clients that joined the Socket.IO room `event_<id>` (via `socket.emit('join_event', eventId)` on page load) receive this event and update the seat's visual state in real time.

**To reproduce:**
1. Open `http://localhost:4200` in two browser windows.
2. Log in as two different users, navigate to the same event's seat-selection page in both windows.
3. Purchase a seat in window 1. Watch the seat immediately turn unavailable in window 2.

---

### 3. Ticket Cannot Be Reused (QR Scan Anti-Double-Use)

**Scenario:** A ticket that has already been scanned/validated cannot be scanned again.

**How it works:** `POST /api/tickets/:id/validate` uses `SELECT … FOR UPDATE` to lock the ticket row, then checks `status`. If it is already `USED` (or `EXPIRED`/`CANCELLED`), the endpoint returns HTTP 400 `"Ticket cannot be validated (current status: USED)"`. The status is set to `USED` atomically within the same transaction.

**To reproduce:**
```bash
TOKEN="<admin_or_any_token>"
TICKET_ID=1

# First scan – succeeds
curl -s -X POST http://localhost:3000/api/tickets/$TICKET_ID/validate \
  -H "Authorization: Bearer $TOKEN"
# → {"message":"Ticket validated successfully","ticketId":1,"status":"USED"}

# Second scan – rejected
curl -s -X POST http://localhost:3000/api/tickets/$TICKET_ID/validate \
  -H "Authorization: Bearer $TOKEN"
# → {"error":"Ticket cannot be validated (current status: USED)"}
```

---

### 4. Cannot Buy After Event Start

**Scenario:** A user attempts to purchase a ticket after the event has already started.

**How it works:** Inside the purchase transaction, the backend compares `new Date()` against `seat.start_time` (fetched with the locked seat row). If `now >= start_time`, the transaction is rolled back and HTTP 400 `"Cannot purchase ticket after event has started"` is returned.

**To reproduce:** Create an event with a `start_time` in the past, then attempt to purchase a seat for it:

```bash
# Create a past event (admin)
curl -s -X POST http://localhost:3000/api/events \
  -H "Authorization: Bearer <admin_token>" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Past Event",
    "start_time": "2020-01-01T00:00:00Z",
    "end_time": "2020-01-01T03:00:00Z",
    "capacity": 10
  }'

# Attempt purchase (any user)
curl -s -X POST http://localhost:3000/api/tickets/purchase \
  -H "Authorization: Bearer <user_token>" \
  -H "Content-Type: application/json" \
  -d '{"seatId": <seat_id>}'
# → {"error":"Cannot purchase ticket after event has started"}
```

---

## Blockchain Logs

Every ticket `SOLD` and `USED` action is recorded as an immutable transaction on the local Ethereum chain (Ganache). On startup the backend deploys the `TicketLogger` Solidity contract and logs its address to stdout:

```
TicketLogger contract deployed at: 0xAbCd...
```

### Viewing logs via the API

```bash
curl http://localhost:3000/api/blockchain/logs/1
```

Response:
```json
[
  { "ticketId": 1, "action": "SOLD", "timestamp": 1718000000 },
  { "ticketId": 1, "action": "USED", "timestamp": 1718001000 }
]
```

### Viewing logs via Ganache RPC

```bash
# Check the block count to see how many transactions have been mined
curl -s -X POST http://localhost:8545 \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}'
```

### Viewing logs via backend container stdout

```bash
docker logs ticketing-backend --follow
```

Every `logEvent` call prints a confirmation or error to the container log.

---

## Admin Usage

1. Navigate to `http://localhost:4200` and log in as `admin` / `admin123`.
2. You are redirected to the **Admin Dashboard**.
3. **Create Event:** Fill in the event name, start/end times, and capacity. Seats are auto-generated (1 … capacity).
4. **Delete Event:** Click the delete button next to any event. All associated seats and tickets are cascade-deleted.
5. **QR Validation:** Navigate to the **QR Scanner** page and use the scanner to validate tickets at the door. Admins can validate any ticket; regular users can only access their own.

---

## Environment Variables

These variables are set in `docker-compose.yml` for the `backend` service. Copy `backend/.env.example` to `backend/.env` for local development outside Docker.

| Variable       | Default value                              | Description                                  |
|----------------|--------------------------------------------|----------------------------------------------|
| `DB_HOST`      | `postgres`                                 | PostgreSQL hostname                          |
| `DB_PORT`      | `5432`                                     | PostgreSQL port                              |
| `DB_NAME`      | `ticketing`                                | Database name                                |
| `DB_USER`      | `ticketing_user`                           | Database user                                |
| `DB_PASSWORD`  | `ticketing_pass`                           | Database password                            |
| `JWT_SECRET`   | `supersecretjwtkey_change_in_production`   | Secret key for signing JWTs — **change this in production** |
| `GANACHE_URL`  | `http://ganache:8545`                      | Ganache JSON-RPC endpoint                    |
| `PORT`         | `3000`                                     | Port the Express server listens on           |
| `NODE_ENV`     | `production`                               | Node environment                             |

> ⚠️ **Security note:** The `JWT_SECRET` and database password values in `docker-compose.yml` are for local development only. In any production deployment, inject these values via a secrets manager or CI/CD environment and never commit real credentials to source control.
