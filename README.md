# Allo Inventory & Reservation System

An inventory-control and order-fulfillment platform built for multi-warehouse retail brands. The system addresses a critical Checkout race condition by temporarily reserving stock allocations, avoiding double-bookings during payment processing while preventing stock locking on abandoned carts.

---

##  Live Demo
https://allo-inventory-reservation-seven.vercel.app/

##  How to Run the App (Locally & Production)

Highly compatible with standard node development engines:

### 1. Configure Environment Variables
Copy `.env.example` to establish configuration structures:
```bash
cp .env.example .env
```
Ensure `GEMINI_API_KEY` is logged for server integration (automatically set in the AI Studio platform).

### 2. Install Dependencies
```bash
npm install
```

### 3. Run Development Server
```bash
npm run dev
```
This boots the full-stack system:
* An **Express API Server** active on port `3000`.
* An active **Vite development server** serving fast, type-safe hot-replaced assets.

### 4. Build and Run Production Execution
```bash
# Compile client components and bundle backend scripts
npm run build

# Boot compiled CommonJS production builds
npm start
```

### 5. Seeding & Storage
The application utilizes a local file-based database JSON engine (`db.json`) located at the workspace root to persist changes across server restarts. 
To reset to original seeded listings of Allo inventory items and warehouses, click **"Flush & Seed DB"** inside the web dashboard. This wipes reservations, resets allocations, and restores warehouse stock capacities instantly.

---

##  Core Engineering Specs

### 1. Concurrency-Safe Allocations (Preventing Race Conditions)
Retail and D2C brands experience massive spikes during high-demand product drops. Standard reads and subsequent updates with asynchronous database hops introduce race conditions where two threads read the same stock levels and double-book a single unit.

* **Atomic Synced Thread Locks:** In Node.js, the event loop operates on a single execution thread. Our database engine (`/src/server/db.ts`) handles checks, available calculations, stock deduction, and reservation logging in a single, synchronous code block with **zero intermediate await statements**.
* **Double-Booking Prevention:** Since no asynchronous task-switching can interleave midblock, any concurrent API request is strictly serialized. If SFO-1 holds only 1 unit of `Allo Keylight Matrix` and 20 shoppers fire concurrent requests, only the first request is executed in the synchronous ticketing slot. The remaining 19 are safely returned a `409 Insufficient Stock` conflict code.
* **Live Concurrency Test Sandbox:** The UI incorporates a **"Simulate Race Condition"** trigger that shoots two parallel requests at the exact same millisecond. The diagnostics screen shows exactly one call successfully reserving the unit and the other rejection with a `409` conflict, confirming thread-locks exist in practice.

### 2. Double-Safeguard Reservation Expired Sweepers
Reservations hold warehouse stock for a limited time (e.g., 10 minutes) to keep carts from locking physical inventory indefinitely. The Allo system employs a dual-safeguard mechanism to release unconfirmed stocks:

1. **Active Background Worker Sweep:** In production, a server-side timer actively checks for and releases expired status holds every `5 seconds`. This actively pushes updated stocks to client monitors, meaning the browser's active timer ticks down and shifts status in real-time without needing manual page reloads.
2. **Lazy Event Sweeper (Fail-Safe):** Before any stock check, reservation, checkout list, or confirm event, we trigger a fast inline sweep of outstanding holds. Even if the background worker experiences server thread blocks, it's mathematically impossible for a shopper to see or reserve obsolete allocations.

### 3. Idempotent-Key Header Implementation
Unreliable mobile network connections cause checkout clients to frequently re-submit requests when packets are dropped. If a client retries a reservation request without idempotency, they might accidentally book the remaining units twice or deplete stock.

* **Transactional Header Matching:** The server monitors standard headers `Idempotency-Key` or `X-Idempotency-Key`. On successful or failed executions, the resulting HTTP status code and response body are written synchronously to an `idempotencyRecords` cache.
* **Side-Effect Mitigation:** Retried requests on identical keys bypass stock alterations, returning the original response payload (e.g., original Reservation ID). 
* The system is fully testable via the dashboard using the **"Validate Idempotency Header Retries"** action in the testing console footprint.

---

##  Trade-offs & Future Architectures

* **Scaling Horizontally (Multi-Instance Replicas):** 
  * *Current Choice:* Synchronous synchronous blocks are perfectly concurrency-safe inside single-instance runtimes (like the Google Cloud Run sandbox container).
  * *Production Scale:* If scaling is configured across multiple nodes (horizontal scaling), a **Distributed Lock Manager** is necessary. We would transition to Redlock on Redis or utilize database-level pessimistic locks (`SELECT ... FOR UPDATE` transactions) in PostgreSQL.
* **Database Choice:** 
  * *Current Choice:* High-performance local file-based JSON database with automatic schema seeding.
  * *Production Scale:* Transitioning to Supabase PostgreSQL or Google Cloud Spanner coupled with Prisma to enable secure connection pooling, active row locking, and persistent history logging.
