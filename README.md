# Nissmart — Prototype

This repository contains a Django REST backend and an Angular frontend prototype for a micro-savings / payout platform.

Quick contents
- `Backend/` — Django project (`nissmart`) and raw SQL schema in `database/nissmart.sql`.
- `Frontend/` — Angular app (`nissmart`) using Tailwind and Chart.js.

Prerequisites
- Python 3.10+ (recommended)
- Node 18+ / npm 9+
- MySQL server for the example dataset

How to run the backend
1. Open a terminal and create a virtual environment:

```powershell
cd Backend\nissmart
python -m venv .venv; .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

2. Configure environment variables (see next section), then apply migrations or import the provided SQL seed:

If you want to import the provided SQL seed into MySQL:

```powershell
mysql -u root -p your_database_name < ..\..\database\nissmart.sql
```

Or run Django migrations (project uses raw SQL endpoints but migrations may exist):

```powershell
python manage.py migrate
```

3. Start the Django dev server:

```powershell
python manage.py runserver 0.0.0.0:8000
```

How to run the frontend
1. Install dependencies and start the dev server:

```powershell
cd Frontend\nissmart
npm install
npm run start
```

2. Open `http://localhost:4200` in your browser (or the address shown by the dev server).

Required environment variables
- Backend (Django) — set in your shell or `.env` file as appropriate:
	- `SECRET_KEY` — Django secret key (development only)
	- `DATABASE_URL` or DB-specific vars used in `settings.py` (e.g., `DB_NAME`, `DB_USER`, `DB_PASS`, `DB_HOST`, `DB_PORT`)
	- `CORS_ALLOWED_ORIGINS` — set to allow the frontend origin during development (e.g., `http://localhost:4200`)

- Frontend (Angular) — environment file sets API root by default. If you need to override:
	- `API_ROOT` (example: `http://localhost:8000/api`)

Setup notes
- The backend prototype uses raw SQL endpoints and an `idempotency_keys` table — see `Backend/nissmart/api/views.py` for the implementation details.
- A ready SQL seed is at `database/nissmart.sql` (import to a MySQL DB to get sample users/transactions).
- Chart.js is used by the frontend and is included in `package.json` (installed via `npm install`).

Troubleshooting
- If `ng serve` fails, run `ng cache clean` and retry `npm install` then `npm run start`.
- If backend POST endpoints return 500, check Django server logs (stack traces) and ensure the correct `SECRET_KEY` and DB connection are set.

Further work and notes
- This is a prototype: do not use the provided credentials or settings in production. Idempotency and transaction handling are implemented at the DB level for the prototype.
- For SSR or production deployment, ensure Angular Universal build steps and server bundling are configured.

If you want, I can add a `run-dev.ps1` script to start both frontend and backend together.
