# Nissmart Demo – Video Transcript

Duration target: 3–5 minutes

Intro
- Hi — I'm [Your Name]. This is a short walkthrough of Nissmart, a prototype micro-savings and payout platform.
- I will show the core user flows, how the backend ensures safety, and a quick look at the dashboards.

System overview (20s)
- Nissmart provides users with wallets where they can deposit, transfer internally, and withdraw funds.
- Backend is Django with a raw-SQL ledger approach for consistency. Frontend is Angular with user/admin dashboards.

Deposit demo (45s)
- On the user dashboard, I create a deposit by entering an amount and clicking `Deposit`.
- The frontend sends a `POST /api/deposit` request with an `Idempotency-Key` header.
- The backend validates the request, locks the wallet row, appends a `transactions` ledger row, updates `wallets.balance`, and returns success.
- The UI refreshes balance and transactions. Idempotency prevents accidental double-processing if you hit the button twice.

Internal transfer demo (60s)
- I'll select user A and send to user B.
- The client calls `POST /api/transfer` with `Idempotency-Key`.
- Server validates inputs, acquires locks (SELECT ... FOR UPDATE) on both wallets, ensures A has enough balance, creates a debit transaction and a credit transaction in the same DB transaction, updates both balances, and returns success.
- UI updates both users' dashboards via event streams or polling.

Withdrawal demo (45s)
- From the user dashboard, click `Withdraw`.
- The backend validates balance, creates a `withdrawals` row with status `pending`, attempts a (simulated) external transfer, and on success posts the debit to the ledger and marks the withdrawal `succeeded`.
- If external payout fails the withdrawal is marked `failed` and a reversal path exists.

Architecture & Safety notes (30s)
- Important measures: DB row-level locking to avoid double-spend, transactions to ensure atomicity, and an `idempotency_keys` table to make POSTs idempotent.
- We intentionally separate `transactions` (immutable ledger) and `wallets.balance` (fast snapshot) to balance integrity and performance.

Closing (10s)
- This prototype demonstrates safe, auditable money movements and a simple admin/user UX. For production we would add background workers for external payouts, monitoring, more robust reconciliation and rate-limiting.
- Thanks — happy to walk through code next or export these diagrams as images.

Notes to presenter
- Mention the `Idempotency-Key` behavior and show the `transactions` log in the admin dashboard for transparency.
- Call out the `database/nissmart.sql` seed if you want to show seeded users.
