# System Architecture — Distributed Ticketing System

## Table of Contents

1. [System Overview](#system-overview)
2. [Component Diagram](#component-diagram)
3. [Service Descriptions](#service-descriptions)
4. [Data Flow Diagrams](#data-flow-diagrams)
5. [Security Architecture](#security-architecture)
6. [Database Schema](#database-schema)
7. [Blockchain Architecture](#blockchain-architecture)
8. [WebSocket Architecture](#websocket-architecture)
9. [Cron Job](#cron-job)
10. [QR Code Flow](#qr-code-flow)
11. [Docker Network Diagram](#docker-network-diagram)
12. [API Endpoints Reference](#api-endpoints-reference)
13. [Scalability Notes](#scalability-notes)

---

## System Overview

The Distributed Ticketing System is a containerised full-stack application that sells, manages, and validates event tickets. Its key design goals are:

- **Atomicity** – ticket purchases are transactional at the database layer; concurrent buyers can never both acquire the same seat.
- **Real-time UX** – seat availability reflects the live state of the database across every connected browser via WebSocket push.
- **Immutable audit trail** – every significant ticket lifecycle event (`SOLD`, `USED`) is written to an Ethereum smart contract on a local Ganache chain, producing a tamper-evident log without the overhead of a public blockchain.
- **Anti-fraud** – QR code validation marks tickets `USED` atomically, making re-entry physically impossible.

---

## Component Diagram

```
                        ┌──────────────────────────────────────────────────────┐
                        │                  Docker bridge network                │
                        │                                                        │
  ┌──────────┐          │  ┌──────────────────────────────────────────────┐     │
  │          │  :4200   │  │            ticketing-frontend                 │     │
  │ Browser  │◄────────►│  │  nginx (port 80)  ──►  Angular SPA (dist/)   │     │
  │          │          │  └───────────────────────┬──────────────────────┘     │
  └──────────┘          │                          │ HTTP REST + WebSocket       │
                        │                          ▼                             │
                        │  ┌──────────────────────────────────────────────┐     │
                        │  │            ticketing-backend                  │     │
                        │  │  Express :3000  +  Socket.IO                 │     │
                        │  │  ┌──────────────────────────────────────┐    │     │
                        │  │  │  Routes                              │    │     │
                        │  │  │  /api/auth  /api/events              │    │     │
                        │  │  │  /api/seats /api/tickets             │    │     │
                        │  │  │  /api/blockchain  /health            │    │     │
                        │  │  └─────────────┬────────────────────────┘    │     │
                        │  │               │                               │     │
                        │  │    ┌──────────┼──────────┐                   │     │
                        │  │    ▼          ▼          ▼                   │     │
                        │  │  DB pool  Blockchain  Socket.IO              │     │
                        │  └────┬──────────┬──────────────────────────────┘     │
                        │       │          │                                     │
                        │       ▼          ▼                                     │
                        │  ┌─────────┐  ┌─────────┐                            │
                        │  │postgres │  │ ganache │                            │
                        │  │  :5432  │  │  :8545  │                            │
                        │  └─────────┘  └─────────┘                            │
                        └──────────────────────────────────────────────────────┘
```

---

## Service Descriptions

### ticketing-frontend

| Property    | Value                         |
|-------------|-------------------------------|
| Image       | Built from `frontend/Dockerfile` |
| Runtime     | nginx alpine                  |
| Exposed port| 4200 → 80 (nginx)             |
| Depends on  | backend                       |

An Angular 17 single-page application compiled at build time and served by nginx. The build output (`dist/`) is copied into the nginx image; there is no Node.js process at runtime. nginx acts purely as a static file server and proxies no API traffic — the Angular app calls the backend directly via its browser-side HTTP client using the configured `environment.apiUrl`.

Angular modules of note:
- **AppRoutingModule** – lazy/eager routes protected by `AuthGuard` (user) and `AdminGuard` (admin).
- **AuthInterceptor** – attaches the JWT `Authorization: Bearer …` header to every outgoing HTTP request automatically.
- **SocketService** – wraps Socket.IO client; joins/leaves event rooms and translates `seat_updated` events into Observable streams.

### ticketing-backend

| Property    | Value                               |
|-------------|-------------------------------------|
| Image       | Built from `backend/Dockerfile`     |
| Runtime     | Node.js 18                          |
| Exposed port| 3000                                |
| Depends on  | postgres (healthy), ganache (started)|

An Express 4 HTTP server co-hosted with a Socket.IO server on the same `http.Server` instance. The process:
1. Initialises the PostgreSQL connection pool (`pg`).
2. Starts the cron job (`node-cron`) for ticket expiry.
3. Attempts to connect to Ganache and deploy `TicketLogger.sol` (failure is non-fatal; the app continues without blockchain logging).
4. Begins accepting HTTP and WebSocket connections.

Rate limiting is applied globally (200 req/15 min) with a stricter limit on auth routes (20 req/15 min).

### ticketing-postgres

| Property    | Value                                              |
|-------------|----------------------------------------------------|
| Image       | `postgres:15-alpine`                               |
| Exposed port| 5432                                               |
| Volume      | `postgres_data` (persistent), `init.sql` (seed)    |

PostgreSQL 15. The `init.sql` migration is mounted into `/docker-entrypoint-initdb.d/` and runs exactly once on first container start. It creates the four application tables and seeds the admin user.

A healthcheck (`pg_isready`) gates the backend startup to prevent connection errors before the database is ready.

### ticketing-ganache

| Property    | Value                         |
|-------------|-------------------------------|
| Image       | `trufflesuite/ganache:latest` |
| Exposed port| 8545                          |

A deterministic local Ethereum node. The `--deterministic` flag means the same 10 funded accounts with known private keys are available on every container restart. The `TicketLogger` contract is re-deployed each time the backend starts (the contract address changes between restarts but this is acceptable for a development environment).

---

## Data Flow Diagrams

### Ticket Purchase Flow

```
Browser                  Backend (Express)              PostgreSQL           Ganache
  │                            │                             │                  │
  │  POST /api/tickets/purchase│                             │                  │
  │  { seatId }                │                             │                  │
  │──────────────────────────►│                             │                  │
  │                            │  BEGIN TRANSACTION          │                  │
  │                            │────────────────────────────►│                  │
  │                            │  SELECT seat FOR UPDATE     │                  │
  │                            │────────────────────────────►│                  │
  │                            │◄────────────────────────────│                  │
  │                            │  [check status=AVAILABLE]   │                  │
  │                            │  [check now < start_time]   │                  │
  │                            │  UPDATE seat SET SOLD       │                  │
  │                            │────────────────────────────►│                  │
  │                            │  INSERT ticket              │                  │
  │                            │────────────────────────────►│                  │
  │                            │  COMMIT                     │                  │
  │                            │────────────────────────────►│                  │
  │                            │  generateQRCode(payload)    │                  │
  │                            │  logEvent(ticketId,'SOLD')──┼─────────────────►│
  │                            │  (non-blocking)             │                  │
  │                            │  io.emit('seat_updated')    │                  │
  │                            │  → all sockets in room      │                  │
  │◄──────────────────────────│                             │                  │
  │  201 { ticket, qrCode }    │                             │                  │
```

### Real-Time Update Flow

```
Socket.IO server (backend)          Client A (buyer)      Client B (observer)
        │                                  │                      │
        │        connection                │                      │
        │◄─────────────────────────────────│                      │
        │        join_event(42)            │                      │
        │◄─────────────────────────────────│                      │
        │        connection                │                      │
        │◄──────────────────────────────────────────────────────►│
        │        join_event(42)            │                      │
        │◄──────────────────────────────────────────────────────►│
        │                                  │                      │
        │  [Client A purchases seat 7]     │                      │
        │                                  │                      │
        │  emit('seat_updated',            │                      │
        │    { seatId:7, status:'SOLD' })  │                      │
        │──────────────────────────────────┼─────────────────────►│
        │                                  │                      │
        │                          [seat 7 turns grey in UI]      │
```

### Ticket Validation (QR Scan) Flow

```
Scanner App              Backend                     PostgreSQL          Ganache
    │                       │                             │                 │
    │  POST /api/tickets    │                             │                 │
    │  /:id/validate        │                             │                 │
    │──────────────────────►│                             │                 │
    │                       │  BEGIN TRANSACTION          │                 │
    │                       │────────────────────────────►│                 │
    │                       │  SELECT ticket FOR UPDATE   │                 │
    │                       │────────────────────────────►│                 │
    │                       │◄────────────────────────────│                 │
    │                       │  [status === 'VALID'?]      │                 │
    │                       │  UPDATE SET status='USED'   │                 │
    │                       │────────────────────────────►│                 │
    │                       │  COMMIT                     │                 │
    │                       │────────────────────────────►│                 │
    │                       │  logEvent(ticketId,'USED')──┼────────────────►│
    │◄──────────────────────│  (non-blocking)             │                 │
    │  200 { status:'USED'} │                             │                 │
```

---

## Security Architecture

### Authentication — JWT

1. On login/register the backend signs a JWT with `jsonwebtoken` using the `JWT_SECRET` environment variable. Tokens expire after 24 hours.
2. The JWT payload contains `{ id, username, role }`.
3. The `authenticate` middleware in `backend/src/middleware/auth.js` extracts and verifies the token from the `Authorization: Bearer …` header on every protected route.
4. The `requireAdmin` middleware additionally asserts `role === 'ADMIN'` for admin-only endpoints.

### Password Hashing — bcrypt

Passwords are hashed with `bcryptjs` using a cost factor of 10 before storage. Plain-text passwords are never persisted.

### Route Guards (Angular)

- **AuthGuard** – redirects unauthenticated users to `/login` for any protected route.
- **AdminGuard** – redirects non-admin users away from the admin dashboard.
- **AuthInterceptor** – reads the JWT from `localStorage` and injects it as `Authorization: Bearer …` on every HTTP request automatically.

### Rate Limiting

`express-rate-limit` restricts all routes to 200 requests per 15 minutes per IP, and auth routes (`/api/auth`) to 20 requests per 15 minutes, mitigating brute-force and credential-stuffing attacks.

### Database Row-Level Locking

`SELECT … FOR UPDATE` is used in both the purchase and validate flows to prevent race conditions. This ensures that concurrent requests for the same seat or ticket are serialised at the database level.

---

## Database Schema

All tables are created by `backend/migrations/init.sql` and loaded automatically on first container start.

```
┌─────────────────────────────────┐
│             users               │
├──────────────┬──────────────────┤
│ id           │ SERIAL PK        │
│ username     │ VARCHAR(100) UNIQUE NOT NULL │
│ password     │ VARCHAR(255) NOT NULL       │
│ role         │ VARCHAR(20) DEFAULT 'USER'  │
└──────────────┴──────────────────┘
         │ (1)
         │ purchases
         │ (M)
         ▼
┌─────────────────────────────────┐        ┌─────────────────────────────────┐
│            tickets              │        │             events               │
├──────────────┬──────────────────┤        ├──────────────┬──────────────────┤
│ id           │ SERIAL PK        │        │ id           │ SERIAL PK        │
│ seat_id      │ INT → seats(id)  │        │ name         │ VARCHAR(255)     │
│ user_id      │ INT → users(id)  │        │ start_time   │ TIMESTAMP        │
│ user_name    │ VARCHAR(100)     │        │ end_time     │ TIMESTAMP        │
│ status       │ VARCHAR(20)      │        │ capacity     │ INT              │
│              │ DEFAULT 'VALID'  │        └──────────────┴──────────────────┘
│ purchase_time│ TIMESTAMP        │                 │ (1)
└──────────────┴──────────────────┘                 │ has
         ▲                                           │ (M)
         │ (1)                                       ▼
         │ belongs to                  ┌─────────────────────────────────┐
         │                             │             seats                │
         └─────────────────────────────┤──────────────┬──────────────────┤
                                       │ id           │ SERIAL PK        │
                                       │ event_id     │ INT → events(id) │
                                       │ seat_number  │ INT              │
                                       │ status       │ VARCHAR(20)      │
                                       │              │ DEFAULT 'AVAILABLE'│
                                       └──────────────┴──────────────────┘
```

**Seat status lifecycle:** `AVAILABLE` → `SOLD` (on purchase). The `RESERVED` state is modelled in the schema and frontend but not used in the current purchase flow.

**Ticket status lifecycle:** `VALID` → `USED` (on QR scan) or `EXPIRED` (by cron job when event ends).

**Cascade deletes:** `seats.event_id` has `ON DELETE CASCADE`. Deleting an event removes all its seats. Tickets reference seats with no cascade (tickets are preserved for audit purposes but their seat becomes orphaned — handle with care in production).

---

## Blockchain Architecture

### Smart Contract — TicketLogger.sol

Located at `backend/src/contracts/TicketLogger.sol`, compiled with Solidity `^0.8.0`.

```solidity
contract TicketLogger {
    struct TicketEvent {
        uint256 ticketId;
        string  action;       // "SOLD" | "USED" | "EXPIRED"
        uint256 timestamp;    // block.timestamp (Unix seconds)
    }

    TicketEvent[] public events;
    mapping(uint256 => uint256[]) public ticketEventIndices;

    event TicketAction(uint256 indexed ticketId, string action, uint256 timestamp);

    function logEvent(uint256 ticketId, string memory action) public { … }
    function getEventCount(uint256 ticketId) public view returns (uint256) { … }
    function getEvent(uint256 ticketId, uint256 index) public view returns (…) { … }
}
```

The contract stores a flat array of all events and a per-ticket index mapping, giving O(1) append and O(k) read-by-ticket (where k is the number of events for that ticket).

### Web3.js Integration

`backend/src/services/blockchain.js` handles the full lifecycle:

1. **`initBlockchain()`** — called at server start. Connects to Ganache via `Web3`, uses `accounts[0]` as the deployer, and deploys `TicketLogger` using the pre-compiled ABI and bytecode embedded in the service file. The contract address is printed to stdout.

2. **`logEvent(ticketId, action)`** — called after every successful purchase and validation (non-blocking; errors are caught and logged but do not affect the HTTP response).

3. **`getEvents(ticketId)`** — called by `GET /api/blockchain/logs/:ticketId`. Reads all on-chain log entries for a given ticket and returns them as a JSON array.

If Ganache is unreachable on startup, `blockchainAvailable` is set to `false` and all blockchain calls become no-ops — the rest of the application continues to function normally.

---

## WebSocket Architecture

Socket.IO is initialised on the same `http.Server` instance as Express, so it shares port 3000.

### Room Model

Each event gets its own Socket.IO room named `event_<id>`. This scopes broadcasts so a purchase for Event A does not wake up browsers viewing Event B.

```
Room: event_1  ──►  [socket_A, socket_B, socket_C]
Room: event_2  ──►  [socket_D]
Room: event_5  ──►  [socket_E, socket_F]
```

### Message Flow

| Event (client → server) | Payload     | Description                       |
|--------------------------|-------------|-----------------------------------|
| `join_event`             | `eventId`   | Subscribe to seat updates for an event |
| `leave_event`            | `eventId`   | Unsubscribe                       |

| Event (server → client) | Payload                                          | Description               |
|--------------------------|--------------------------------------------------|---------------------------|
| `seat_updated`           | `{ seatId, seatNumber, status: 'SOLD' }`         | Broadcast on purchase     |

### Angular Integration

`SocketService` wraps the Socket.IO client. The `SeatSelectionComponent` calls `socketService.joinEvent(id)` on `ngOnInit` and `socketService.leaveEvent(id)` on `ngOnDestroy`. An Observable stream emits each `seat_updated` message, and the component updates the in-memory seat array to reflect the new status.

---

## Cron Job

`backend/src/services/cron.js` schedules a `node-cron` task with the expression `* * * * *` (every minute).

**Task:** Execute the following single SQL statement:

```sql
UPDATE tickets
SET status = 'EXPIRED'
FROM seats s
JOIN events e ON s.event_id = e.id
WHERE tickets.seat_id = s.id
  AND e.end_time < NOW()
  AND tickets.status = 'VALID'
RETURNING tickets.id
```

This bulk-updates all `VALID` tickets whose associated event has ended. The row count is logged to stdout when tickets are expired. The cron job uses the same connection pool as all other database operations and does not hold a long-running transaction.

---

## QR Code Flow

```
  Purchase completes (ticket row committed)
            │
            ▼
  qrcode.generateQRCode(payload)
            │
  payload = JSON.stringify({
    ticketId, seatId, seatNumber, eventId, userId
  })
            │
            ▼
  Returns base64 PNG data URL
  e.g. "data:image/png;base64,iVBORw0K..."
            │
            ▼
  Returned to browser in HTTP response { ticket, qrCode }
            │
            ▼
  Angular renders <img [src]="qrCode"> in ticket-qr component
            │
            ▼
  At venue: Admin scans QR with qr-scanner component
            │
  Decodes payload JSON → reads ticketId
            │
            ▼
  POST /api/tickets/:ticketId/validate
  (row-locked, status checked, set to USED)
```

The QR code payload intentionally contains only IDs and seat metadata — no private user data beyond the `userId`. A second scan of the same code hits the validate endpoint which returns HTTP 400 because `status` is already `USED`.

The `GET /api/tickets/:id/qr` endpoint regenerates the QR code on demand from the stored ticket and seat data (no QR image is persisted in the database).

---

## Docker Network Diagram

Docker Compose creates a default bridge network. All containers are on the same network and can reach each other by container name.

```
Host machine
├── localhost:4200  ──►  ticketing-frontend (nginx:80)
├── localhost:3000  ──►  ticketing-backend  (node:3000)
├── localhost:5432  ──►  ticketing-postgres (pg:5432)
└── localhost:8545  ──►  ticketing-ganache  (ganache:8545)

Internal Docker network (bridge)
├── ticketing-frontend  ──► ticketing-backend:3000  (HTTP + WS)
├── ticketing-backend   ──► ticketing-postgres:5432 (pg pool)
└── ticketing-backend   ──► ticketing-ganache:8545  (Web3/HTTP)
```

Container startup order enforced by `depends_on`:
1. `ticketing-postgres` starts and becomes healthy (`pg_isready`).
2. `ticketing-ganache` starts (no healthcheck required; backend retries on error).
3. `ticketing-backend` starts after postgres is healthy and ganache has started.
4. `ticketing-frontend` starts after backend has started.

---

## API Endpoints Reference

### POST `/api/auth/register`
Creates a new `USER` account. Returns a JWT and user object.
- **Body:** `{ username: string, password: string }`
- **Response 201:** `{ token: string, user: { id, username, role } }`
- **Response 409:** Username already taken.

### POST `/api/auth/login`
Authenticates an existing user. Returns a JWT and user object.
- **Body:** `{ username: string, password: string }`
- **Response 200:** `{ token: string, user: { id, username, role } }`
- **Response 401:** Invalid credentials.

### GET `/api/events`
Lists all events ordered by `start_time` ascending. Public.
- **Response 200:** `Event[]`

### POST `/api/events` *(Admin)*
Creates a new event and auto-generates `capacity` seats numbered 1…N. Runs in a transaction.
- **Body:** `{ name, start_time, end_time, capacity }`
- **Response 201:** Created event object.

### DELETE `/api/events/:id` *(Admin)*
Deletes an event. Seats are cascade-deleted by the database FK constraint.
- **Response 200:** `{ message, id }`
- **Response 404:** Event not found.

### GET `/api/seats/:eventId`
Lists all seats for an event, ordered by `seat_number`.
- **Response 200:** `Seat[]`
- **Response 404:** Event not found.

### POST `/api/tickets/purchase` *(Authenticated)*
Purchases a seat. Uses `SELECT … FOR UPDATE` to prevent double-booking. Blocks purchases after `start_time`.
- **Body:** `{ seatId: number }`
- **Response 201:** `{ ticket, qrCode: string (base64 PNG data URL) }`
- **Response 400:** Event has started.
- **Response 409:** Seat not available.

### GET `/api/tickets/my` *(Authenticated)*
Returns all tickets belonging to the authenticated user, with joined seat and event data.
- **Response 200:** Ticket array with `seat_number`, `event_name`, `start_time`, `end_time`.

### GET `/api/tickets/:id/qr` *(Authenticated)*
Regenerates the QR code PNG for a ticket. Users can only access their own tickets; admins can access any.
- **Response 200:** `{ ticketId, qrCode }`
- **Response 403:** Access denied (non-owner, non-admin).
- **Response 404:** Ticket not found.

### POST `/api/tickets/:id/validate` *(Authenticated)*
Validates a ticket. Marks it `USED` atomically. Returns error if already `USED` or `EXPIRED`.
- **Response 200:** `{ message, ticketId, status: 'USED' }`
- **Response 400:** Ticket not in `VALID` state.

### GET `/api/blockchain/logs/:ticketId`
Reads on-chain log entries for a ticket from the deployed `TicketLogger` contract. Returns an empty array if blockchain is unavailable.
- **Response 200:** `{ ticketId, logs: [{ ticketId, action, timestamp }] }`

### GET `/health`
Health probe for container orchestration.
- **Response 200:** `{ status: 'ok' }`

---

## Scalability Notes

The current single-node Docker Compose setup is designed for development and demonstration. The following changes would be required to scale to production:

| Concern              | Current approach                           | Production path                                         |
|----------------------|--------------------------------------------|---------------------------------------------------------|
| **Horizontal scaling** | Single backend container               | Run multiple backend replicas behind a load balancer (e.g. nginx upstream, Kubernetes HPA) |
| **WebSocket stickiness** | In-process Socket.IO store           | Add Redis adapter (`socket.io-redis`) so Socket.IO state is shared across replicas          |
| **Database**         | Single PostgreSQL container                | Managed RDS/Cloud SQL with read replicas, connection pooling via PgBouncer                  |
| **Secrets**          | Plain env vars in docker-compose.yml       | Kubernetes Secrets, AWS Secrets Manager, or HashiCorp Vault                                 |
| **Blockchain**       | Local Ganache, contract re-deployed on restart | Deploy to a persistent testnet (Sepolia) or private chain with stable contract address |
| **QR storage**       | Generated on-demand, never stored          | Store base64 PNG in object storage (S3) or DB for faster retrieval at high volume            |
| **Rate limiting**    | In-process `express-rate-limit`            | Centralised rate limiting at API gateway or Redis-backed store shared across instances      |
| **Frontend CDN**     | nginx container                            | Serve static Angular build from a CDN (CloudFront, Cloudflare Pages)                       |
| **Cron job**         | Runs in every backend process              | Move to a dedicated worker or use a scheduled job (Kubernetes CronJob, AWS EventBridge)     |
