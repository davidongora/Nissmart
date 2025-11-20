# Nissmart Backend (Prototype)

This Django REST prototype implements a micro-savings transaction engine using raw SQL queries and basic transaction safety.

How to run (development):

1. Create a Python virtualenv and install dependencies:

```powershell
python -m venv .venv; .\.venv\Scripts\Activate.ps1
pip install django djangorestframework mysqlclient
```

2. Set environment variables for MySQL (optional). By default the settings attempt to use MySQL. If you don't have MySQL, set `DJANGO_DB_ENGINE` to `django.db.backends.sqlite3` and `MYSQL_DATABASE` to a sqlite path (e.g. `db.sqlite3`).

Required env vars (example):

```powershell
$env:MYSQL_DATABASE='nissmart'
$env:MYSQL_USER='root'
$env:MYSQL_PASSWORD='password'
$env:MYSQL_HOST='127.0.0.1'
$env:MYSQL_PORT='3306'
```

3. Run the Django development server:

```powershell
python manage.py runserver
```

The `api` app will ensure necessary tables are created at startup (using raw SQL). Endpoints are available under `/api/`.

Endpoints:
- `POST /api/users` - Create user (body: `name`, `email`)
- `POST /api/deposit` - Deposit (body: `user_id`, `amount`)
- `POST /api/transfer` - Internal transfer (body: `from_user`, `to_user`, `amount`)
- `POST /api/withdraw` - Withdraw (body: `user_id`, `amount`)
- `GET /api/balance/<user_id>` - Get balance
- `GET /api/transactions/<user_id>` - Transaction history

