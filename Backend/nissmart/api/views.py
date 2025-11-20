import logging
from decimal import Decimal
import json

from django.db import connection, transaction, IntegrityError
from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework import status

logger = logging.getLogger('api.views')


def _ensure_account_exists(cur, user_id):
    cur.execute('SELECT id FROM accounts WHERE user_id=%s', [user_id])
    if not cur.fetchone():
        cur.execute('INSERT INTO accounts (user_id, balance) VALUES (%s, %s)', [user_id, '0.00'])


def _user_exists(cur, user_id):
    cur.execute('SELECT id FROM users WHERE id=%s', [user_id])
    return bool(cur.fetchone())


def _get_idempotency(cur, key):
    cur.execute('SELECT response_status, response_body FROM idempotency_keys WHERE `key`=%s', [key])
    row = cur.fetchone()
    if not row:
        return None
    status_code, body = row[0], row[1]
    try:
        parsed = json.loads(body) if body else {}
    except Exception:
        parsed = {'result': body}
    return int(status_code) if status_code else 200, parsed


@api_view(['POST'])
def create_user(request):
    name = request.data.get('name')
    email = request.data.get('email')
    if not name:
        return Response({'error': 'name is required'}, status=status.HTTP_400_BAD_REQUEST)

    with connection.cursor() as cur:
        try:
            cur.execute('INSERT INTO users (name, email) VALUES (%s, %s)', [name, email])
            user_id = cur.lastrowid
            cur.execute('INSERT INTO accounts (user_id, balance) VALUES (%s, %s)', [user_id, '0.00'])
        except Exception as e:
            logger.exception('create_user failed')
            return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    return Response({'id': user_id, 'name': name, 'email': email}, status=status.HTTP_201_CREATED)


@api_view(['GET', 'POST'])
def users(request):
    """If GET: list users. If POST: create user (delegates to create_user)."""
    if request.method == 'POST':
        # The incoming `request` here is a DRF Request (already wrapped).
        # When calling another @api_view-decorated function we must pass
        # the original Django HttpRequest (available as request._request),
        # otherwise DRF will try to wrap a DRF Request again and assert.
        django_req = getattr(request, '_request', request)
        impl = getattr(create_user, '__wrapped__', None)
        if impl:
            return impl(django_req)
        return create_user(django_req)

    # GET: list users
    with connection.cursor() as cur:
        cur.execute('SELECT id, name, email, created_at FROM users ORDER BY id LIMIT 1000')
        rows = cur.fetchall()
        users = []
        for r in rows:
            users.append({'id': r[0], 'name': r[1], 'email': r[2], 'created_at': r[3].isoformat() if hasattr(r[3], 'isoformat') else str(r[3])})
        return Response({'users': users}, status=status.HTTP_200_OK)


@api_view(['POST'])
def deposit(request):
    user_id = request.data.get('user_id')
    amount = request.data.get('amount')
    if not user_id or amount is None:
        return Response({'error': 'user_id and amount required'}, status=status.HTTP_400_BAD_REQUEST)

    # coerce user_id to int
    try:
        user_id = int(user_id)
    except Exception:
        return Response({'error': 'invalid user_id'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        amt = Decimal(str(amount))
        if amt <= 0:
            return Response({'error': 'amount must be positive'}, status=status.HTTP_400_BAD_REQUEST)
    except Exception:
        return Response({'error': 'invalid amount'}, status=status.HTTP_400_BAD_REQUEST)

    # Idempotency header
    idem = request.META.get('HTTP_IDEMPOTENCY_KEY')
    # development debug: log incoming request metadata for intermittent debugging
    logger.debug("deposit request incoming: path=%s method=%s remote=%s idempotency=%s body=%s",
                 request.path, request.method, request.META.get('REMOTE_ADDR'), idem, request.data)

    with transaction.atomic():
        with connection.cursor() as cur:
            # return previous response if idempotency key exists
            if idem:
                prev = _get_idempotency(cur, idem)
                if prev:
                    return Response(prev[1], status=prev[0])

            # ensure user exists
            if not _user_exists(cur, user_id):
                return Response({'error': 'user not found'}, status=status.HTTP_404_NOT_FOUND)

            _ensure_account_exists(cur, user_id)
            # lock account row
            cur.execute('SELECT balance FROM accounts WHERE user_id=%s FOR UPDATE', [user_id])
            row = cur.fetchone()
            if not row:
                return Response({'error': 'account not found'}, status=status.HTTP_404_NOT_FOUND)
            balance = Decimal(str(row[0]))
            new_balance = balance + amt
            cur.execute('UPDATE accounts SET balance=%s WHERE user_id=%s', [str(new_balance), user_id])
            # metadata must be valid JSON for MySQL JSON column
            cur.execute('INSERT INTO transactions (type, to_user, amount, status, metadata) VALUES (%s, %s, %s, %s, %s)',
                        ['deposit', user_id, str(amt), 'completed', json.dumps({})])

            resp_body = {'status': 'ok', 'user_id': user_id, 'amount': str(amt)}

            if idem:
                try:
                    cur.execute('INSERT INTO idempotency_keys (`key`, endpoint, user_id, response_status, response_body, expires_at) VALUES (%s, %s, %s, %s, %s, DATE_ADD(NOW(), INTERVAL 7 DAY))',
                                [idem, '/api/deposit', user_id, 200, json.dumps(resp_body)])
                except IntegrityError:
                    # concurrent insert, return stored response
                    prev = _get_idempotency(cur, idem)
                    if prev:
                        return Response(prev[1], status=prev[0])

    return Response(resp_body, status=status.HTTP_200_OK)


@api_view(['POST'])
def transfer(request):
    from_user = request.data.get('from_user')
    to_user = request.data.get('to_user')
    amount = request.data.get('amount')
    if not from_user or not to_user or amount is None:
        return Response({'error': 'from_user, to_user and amount required'}, status=status.HTTP_400_BAD_REQUEST)
    if from_user == to_user:
        return Response({'error': 'cannot transfer to same user'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        amt = Decimal(str(amount))
        if amt <= 0:
            return Response({'error': 'amount must be positive'}, status=status.HTTP_400_BAD_REQUEST)
    except Exception:
        return Response({'error': 'invalid amount'}, status=status.HTTP_400_BAD_REQUEST)

    # idempotency header
    idem = request.META.get('HTTP_IDEMPOTENCY_KEY')
    # development debug: log incoming request metadata for intermittent debugging
    logger.debug("transfer request incoming: path=%s method=%s remote=%s idempotency=%s body=%s",
                 request.path, request.method, request.META.get('REMOTE_ADDR'), idem, request.data)

    # coerce user ids to int and validate
    try:
        from_user = int(from_user)
        to_user = int(to_user)
    except Exception:
        return Response({'error': 'invalid user id(s)'}, status=status.HTTP_400_BAD_REQUEST)

    # Lock ordering to avoid deadlocks: lock smaller user_id first
    u1, u2 = (from_user, to_user) if from_user <= to_user else (to_user, from_user)

    with transaction.atomic():
        with connection.cursor() as cur:
            # idempotency check
            if idem:
                prev = _get_idempotency(cur, idem)
                if prev:
                    return Response(prev[1], status=prev[0])

            # ensure users exist before creating accounts or touching balances
            if not _user_exists(cur, from_user) or not _user_exists(cur, to_user):
                return Response({'error': 'from_user or to_user not found'}, status=status.HTTP_404_NOT_FOUND)

            _ensure_account_exists(cur, from_user)
            _ensure_account_exists(cur, to_user)

            cur.execute('SELECT user_id, balance FROM accounts WHERE user_id IN (%s, %s) FOR UPDATE', [u1, u2])
            rows = cur.fetchall()
            # Convert rows to dict
            bal_map = {int(r[0]): Decimal(str(r[1])) for r in rows}
            from_bal = bal_map.get(int(from_user), Decimal('0'))
            if from_bal < amt:
                return Response({'error': 'insufficient funds'}, status=status.HTTP_400_BAD_REQUEST)

            new_from = from_bal - amt
            to_bal = bal_map.get(int(to_user), Decimal('0'))
            new_to = to_bal + amt

            cur.execute('UPDATE accounts SET balance=%s WHERE user_id=%s', [str(new_from), from_user])
            cur.execute('UPDATE accounts SET balance=%s WHERE user_id=%s', [str(new_to), to_user])

            cur.execute('INSERT INTO transactions (type, from_user, to_user, amount, status, metadata) VALUES (%s, %s, %s, %s, %s, %s)',
                        ['transfer', from_user, to_user, str(amt), 'completed', json.dumps({})])

            resp_body = {'status': 'ok', 'from_user': from_user, 'to_user': to_user, 'amount': str(amt)}

            if idem:
                try:
                    cur.execute('INSERT INTO idempotency_keys (`key`, endpoint, user_id, response_status, response_body, expires_at) VALUES (%s, %s, %s, %s, %s, DATE_ADD(NOW(), INTERVAL 7 DAY))',
                                [idem, '/api/transfer', from_user, 200, json.dumps(resp_body)])
                except IntegrityError:
                    # concurrent insert, return stored response
                    prev = _get_idempotency(cur, idem)
                    if prev:
                        return Response(prev[1], status=prev[0])

    return Response(resp_body, status=status.HTTP_200_OK)


@api_view(['POST'])
def withdraw(request):
    user_id = request.data.get('user_id')
    amount = request.data.get('amount')
    if not user_id or amount is None:
        return Response({'error': 'user_id and amount required'}, status=status.HTTP_400_BAD_REQUEST)
    try:
        amt = Decimal(str(amount))
        if amt <= 0:
            return Response({'error': 'amount must be positive'}, status=status.HTTP_400_BAD_REQUEST)
    except Exception:
        return Response({'error': 'invalid amount'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        user_id = int(user_id)
    except Exception:
        return Response({'error': 'invalid user_id'}, status=status.HTTP_400_BAD_REQUEST)
    # idempotency header
    idem = request.META.get('HTTP_IDEMPOTENCY_KEY')
    # development debug: log incoming request metadata for intermittent debugging
    logger.debug("withdraw request incoming: path=%s method=%s remote=%s idempotency=%s body=%s",
                 request.path, request.method, request.META.get('REMOTE_ADDR'), idem, request.data)

    with transaction.atomic():
        with connection.cursor() as cur:
            if idem:
                prev = _get_idempotency(cur, idem)
                if prev:
                    return Response(prev[1], status=prev[0])

            if not _user_exists(cur, user_id):
                return Response({'error': 'user not found'}, status=status.HTTP_404_NOT_FOUND)

            _ensure_account_exists(cur, user_id)
            cur.execute('SELECT balance FROM accounts WHERE user_id=%s FOR UPDATE', [user_id])
            row = cur.fetchone()
            if not row:
                return Response({'error': 'account not found'}, status=status.HTTP_404_NOT_FOUND)
            balance = Decimal(str(row[0]))
            if balance < amt:
                return Response({'error': 'insufficient funds'}, status=status.HTTP_400_BAD_REQUEST)

            # Create withdrawal record as pending
            cur.execute('INSERT INTO withdrawals (user_id, amount, status) VALUES (%s, %s, %s)', [user_id, str(amt), 'pending'])
            wid = cur.lastrowid

            # Simulate external system call (always succeed in prototype)
            external_success = True

            if external_success:
                new_bal = balance - amt
                cur.execute('UPDATE accounts SET balance=%s WHERE user_id=%s', [str(new_bal), user_id])
                cur.execute('UPDATE withdrawals SET status=%s WHERE id=%s', ['completed', wid])
                cur.execute('INSERT INTO transactions (type, from_user, amount, status, metadata) VALUES (%s, %s, %s, %s, %s)',
                            ['withdrawal', user_id, str(amt), 'completed', json.dumps({'note': 'external:ok'})])
                resp_body = {'status': 'completed', 'withdrawal_id': wid}
            else:
                cur.execute('UPDATE withdrawals SET status=%s WHERE id=%s', ['failed', wid])
                cur.execute('INSERT INTO transactions (type, from_user, amount, status, metadata) VALUES (%s, %s, %s, %s, %s)',
                            ['withdrawal', user_id, str(amt), 'failed', json.dumps({'note': 'external:failed'})])
                resp_body = {'status': 'failed'}

            if idem:
                try:
                    cur.execute('INSERT INTO idempotency_keys (`key`, endpoint, user_id, response_status, response_body, expires_at) VALUES (%s, %s, %s, %s, %s, DATE_ADD(NOW(), INTERVAL 7 DAY))',
                                [idem, '/api/withdraw', user_id, 200 if resp_body.get('status') == 'completed' else 500, json.dumps(resp_body)])
                except IntegrityError:
                    prev = _get_idempotency(cur, idem)
                    if prev:
                        return Response(prev[1], status=prev[0])

            return Response(resp_body, status=status.HTTP_200_OK if resp_body.get('status') == 'completed' else status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(['GET'])
def get_balance(request, user_id: int):
    with connection.cursor() as cur:
        cur.execute('SELECT balance FROM accounts WHERE user_id=%s', [user_id])
        row = cur.fetchone()
        if not row:
            return Response({'user_id': user_id, 'balance': '0.00'}, status=status.HTTP_200_OK)
        return Response({'user_id': user_id, 'balance': str(row[0])}, status=status.HTTP_200_OK)


@api_view(['GET'])
def get_transactions(request, user_id: int):
    with connection.cursor() as cur:
        cur.execute('SELECT id, type, from_user, to_user, amount, status, created_at FROM transactions WHERE from_user=%s OR to_user=%s ORDER BY created_at DESC LIMIT 200', [user_id, user_id])
        rows = cur.fetchall()
        txs = []
        for r in rows:
            txs.append({
                'id': r[0],
                'type': r[1],
                'from_user': r[2],
                'to_user': r[3],
                'amount': str(r[4]),
                'status': r[5],
                'created_at': r[6].isoformat() if hasattr(r[6], 'isoformat') else str(r[6])
            })
        return Response({'transactions': txs}, status=status.HTTP_200_OK)


@api_view(['GET'])
def admin_summary(request):
    with connection.cursor() as cur:
        cur.execute('SELECT COUNT(*) FROM users')
        total_users = cur.fetchone()[0]
        cur.execute('SELECT IFNULL(SUM(balance), 0) FROM accounts')
        total_value = cur.fetchone()[0]
        cur.execute("SELECT COUNT(*) FROM transactions WHERE type='transfer'")
        total_transfers = cur.fetchone()[0]
        cur.execute('SELECT COUNT(*) FROM withdrawals WHERE status="completed"')
        total_withdrawals = cur.fetchone()[0]

        return Response({
            'total_users': int(total_users),
            'total_value': str(total_value),
            'total_transfers': int(total_transfers),
            'total_withdrawals': int(total_withdrawals),
        }, status=status.HTTP_200_OK)


@api_view(['GET'])
def admin_transactions(request):
    # basic pagination and filter by type
    ttype = request.query_params.get('type')
    page = int(request.query_params.get('page', 1))
    per_page = int(request.query_params.get('per_page', 50))
    offset = (page - 1) * per_page

    params = []
    sql = 'SELECT id, type, from_user, to_user, amount, status, created_at FROM transactions'
    if ttype:
        sql += ' WHERE type=%s'
        params.append(ttype)
    sql += ' ORDER BY created_at DESC LIMIT %s OFFSET %s'
    params.extend([per_page, offset])

    with connection.cursor() as cur:
        cur.execute(sql, params)
        rows = cur.fetchall()
        txs = []
        for r in rows:
            txs.append({
                'id': r[0],
                'type': r[1],
                'from_user': r[2],
                'to_user': r[3],
                'amount': str(r[4]),
                'status': r[5],
                'created_at': r[6].isoformat() if hasattr(r[6], 'isoformat') else str(r[6])
            })
        return Response({'transactions': txs, 'page': page, 'per_page': per_page}, status=status.HTTP_200_OK)
