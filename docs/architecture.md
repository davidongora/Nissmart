# Nissmart — Architecture & Reasoning

Date: 2025-11-20

## a) System Overview

Nissmart is a prototype micro-savings and payout platform. It provides REST APIs for user creation, deposits, internal transfers and withdrawals, and a set of dashboards (user + admin) implemented in an Angular frontend. The backend is a Django project that executes ledger operations using raw SQL against a MySQL database. The system prioritizes strong consistency for money movements via database-level locking, idempotency to avoid duplicate side-effects, and simple client/server idempotency keys to survive retries.

Key user flows:
- Deposit: user requests a credit to their account (simulated or proxied to an external payment simulator).
- Transfer: user A transfers value to user B within the system.
- Withdrawal: user requests payout — system checks balance, attempts an external transfer (simulated), and records final ledger entries.


## b) Architecture Components

API Service
- Django-based REST endpoints expose JSON APIs under `/api/*`.
- Endpoints use raw SQL via `django.db.connection.cursor()` plus `transaction.atomic()` and `SELECT ... FOR UPDATE` locking for critical sections.
- Each mutating POST supports an `Idempotency-Key` header. The server keeps an `idempotency_keys` table which records the response for a key so repeated requests return the same result without reapplying side-effects.

Database
- MySQL (prototype) hosts the core tables: `users`, `wallets` (accounts), `transactions`, `idempotency_keys`, `transfer_requests`, `withdrawals`.
- All money movements are recorded in `transactions` — the ledger of truth.

Ledger / Transaction tables
- Single source-of-truth ledger (table `transactions`) where every debit/credit is an immutable row with metadata.
- Balance is computed (or stored as an `accounts.balance` field that is updated within the same transaction using `SELECT ... FOR UPDATE` to avoid races).

Dashboard service
- Angular frontend contains `ApiService` (central HTTP client) and `ToastService` for UI notifications.
- Dashboards are single-page routes (user/admin) that call backend APIs and listen to `ApiService.events` (Subject) to update UI on successful operations.

Background processing (optional)
- For real external withdrawals, a background worker or queue (Celery, RQ, or simple cron job) would poll pending withdrawal entries and attempt external transfers, updating statuses on success/failure.
- In the prototype this is mocked synchronously by the API call for simplicity.


## c) Data Model (recommended)

Below are suggested tables and primary columns. Names and columns were chosen to make reasoning, auditability, and strong consistency straightforward.

1) `users`
- `id` (PK, bigint, auto)
- `name` (varchar)
- `email` (varchar, unique)
- `created_at` (datetime)

Rationale: simple user identity record. Email is optional for prototype but useful for admin UX.

2) `wallets` (or `accounts`)
- `id` (PK)
- `user_id` (FK -> users)
- `currency` (varchar)
- `balance` (decimal(20,4))
- `updated_at` (datetime)

Rationale: per-user wallet allows multi-currency later and isolates balance updates. Storing balance gives fast reads; updates require locking.

3) `transactions` (ledger)
- `id` (PK)
- `wallet_id` (FK -> wallets) -- the wallet affected
- `type` (enum: deposit, transfer_debit, transfer_credit, withdrawal_debit, reversal, fee)
- `amount` (decimal) -- positive number
- `balance_after` (decimal) -- optional snapshot for easy reconciliation
- `metadata` (json) -- contextual (counterparty id, external ids)
- `status` (enum) -- usually 'posted' for ledger entries; OR in a separate `withdrawals` table
- `created_at`

Rationale: immutable ledger rows provide audit trail. For transfers we record two rows (debit from A and credit to B) in a single DB transaction.

4) `transfer_requests`
- `id`, `from_wallet_id`, `to_wallet_id`, `amount`, `status` (pending/complete/failed), `idempotency_key`, `created_at`, `completed_at`, `metadata`

Rationale: optional intermediate table to express intent and make long-running transfers, reconciliation or manual review easier. Also useful to surface transfer history in admin.

5) `withdrawals`
- `id`, `wallet_id`, `amount`, `status` (pending/processing/succeeded/failed), `external_reference`, `idempotency_key`, `attempts`, `created_at`, `updated_at`

Rationale: separate lifecycle and status from raw ledger rows. External system interactions are tracked here.

6) `idempotency_keys`
- `key` (PK)
- `endpoint` (varchar)
- `user_id` (nullable)
- `request_hash` (optional)
- `response_status` (int)
- `response_body` (longtext/json)
- `created_at`, `expires_at`

Rationale: server-side idempotency store ensures repeated requests with same `Idempotency-Key` are answered idempotently without being re-applied.

Why this structure
- Separating `transactions` (immutable ledger) and `wallets.balance` (fast-access snapshot) gives a balance between read performance and correctness — updates are done under DB transactions and row locks.
- Intermediate tables (`transfer_requests`, `withdrawals`) make it easier to represent asynchronous or multi-step flows.


## d) Transaction Safety

Avoid negative balances
- The service enforces balance checks under DB row locking (e.g., `SELECT balance FROM wallets WHERE id = ? FOR UPDATE`) inside a `transaction.atomic()` block.
- If a debit would make balance negative, the API returns an error and the transaction aborts.

Avoid double-spend
- All mutating operations run under DB transactions with locks on the affected wallet rows. Concurrent requests that target the same wallet will be serialized by the DB lock, so race conditions can't both succeed.
- Additionally, server-side `idempotency_keys` prevents replayed requests from being applied multiple times.

Ensuring atomicity
- Multi-row operations (transfer: debit A and credit B) are executed in a single DB transaction so either both succeed or none are persisted.
- Use `transaction.atomic()` in Django and `SELECT ... FOR UPDATE` to lock rows used in the transaction.

Idempotency
- Clients should send an `Idempotency-Key` header with mutating POSTs.
- On the server, the handler first checks `idempotency_keys` for the key; if found it returns the stored response. If not found it inserts a placeholder record (or uses an atomic upsert) and proceeds.
- If the operation succeeds, the stored response is updated with status/body. If it fails mid-way, the placeholder expires and clients can retry — the placeholder avoids duplicate side-effects during retries.

Validation
- All inputs are validated both client- and server-side: amount > 0, user IDs exist, currencies match, etc. Schema-level constraints (FKs, numeric types) enforce data integrity.


## e) Error Handling

Failed transfers
- If a transfer cannot be completed (e.g., insufficient funds, DB error), the API returns a descriptive 4xx/5xx response and no ledger entries are posted.
- For partial downstream failures (rare because transfer is internal), the DB transaction rolls back.

Failed withdrawals
- Withdrawals that fail during external transfer are recorded with `status = failed` in `withdrawals` and a reversal or compensating ledger entry may be created to re-credit user's wallet if the debit was already applied.
- For safer flow, perform external transfer only after creating a pending withdrawal row; debit the wallet only once the external transfer is confirmed, or debit immediately and create the pending withdrawal — choice depends on risk model. Prototype debits first with a recorded reversal option.

Unexpected backend errors
- Uncaught exceptions return a 500 and are logged with stack traces. The idempotency placeholder record prevents duplicate side-effects during retries. Admin dashboards expose recent errors for triage.


## f) Assumptions & Trade-offs

Assumptions
- Single-currency prototype; multi-currency would require FX handling and per-currency ledgers.
- MySQL is used and supports `SELECT ... FOR UPDATE` semantics for locking.
- Frontend will persist client-side idempotency keys to survive reloads when appropriate.

Trade-offs
- Storing `wallets.balance` improves read performance at the cost of write complexity (need locks). For high-scale systems, consider an append-only ledger with periodic materialized views.
- For withdrawals the prototype performs synchronous external calls; production should instead queue them to background workers to avoid request timeouts and to improve reliability.
- Idempotency is implemented with a server-side table and client-supplied keys — easy and robust for prototypes but requires careful expiration and cleanup.


---

## FLOW EXPORTS

Mermaid diagrams are provided in `docs/diagrams/*.mmd`. To export to PNG/PDF use `mmdc` (Mermaid CLI) or an online renderer. Example:

```powershell
# install mermaid-cli (requires node)
npm i -g @mermaid-js/mermaid-cli
mmdc -i docs/diagrams/deposit_flow.mmd -o docs/diagrams/deposit_flow.png
mmdc -i docs/diagrams/transfer_flow.mmd -o docs/diagrams/transfer_flow.png
mmdc -i docs/diagrams/withdrawal_flow.mmd -o docs/diagrams/withdrawal_flow.png
```

