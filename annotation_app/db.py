"""
Database access through the official `libsql` package, connected in remote mode to
Turso (or any libSQL server). Nothing is stored on local disk.

    TURSO_DATABASE_URL   libsql://<db>-<org>.turso.io  (or http://127.0.0.1:8080 for `turso dev`)
    TURSO_AUTH_TOKEN     database token (not needed for `turso dev`)

Small helper API used by the stores:

    query(sql, args)                 -> list of row dicts
    query_one(sql, args)             -> row dict or None
    execute(sql, args)               -> Result (rowcount, lastrowid, rows); committed
    transaction([(sql, args), ...])  -> list of Result; all-or-nothing
"""

import threading

import libsql

from config import TURSO_AUTH_TOKEN, TURSO_DATABASE_URL


class DatabaseError(Exception):
    """Any database failure. Deliberately *not* a ValueError, which the API shows to users as a 400."""


class IntegrityError(DatabaseError):
    """A constraint (UNIQUE, NOT NULL, …) was violated."""


class Result:
    def __init__(self, cursor):
        cols = [d[0] for d in (cursor.description or [])]
        self.rows = [dict(zip(cols, row)) for row in cursor.fetchall()] if cols else []
        self.rowcount = cursor.rowcount
        self.lastrowid = cursor.lastrowid


_local = threading.local()


def _connection():
    # One connection per thread (gunicorn serves requests on threads).
    conn = getattr(_local, "conn", None)
    if conn is None:
        kwargs = {"database": TURSO_DATABASE_URL}
        if TURSO_AUTH_TOKEN:
            kwargs["auth_token"] = TURSO_AUTH_TOKEN
        conn = libsql.connect(**kwargs)
        _local.conn = conn
    return conn


def _reset():
    """Drop this thread's connection after a failure so the next call reconnects cleanly."""
    conn = getattr(_local, "conn", None)
    _local.conn = None
    if conn is not None:
        try:
            conn.rollback()
        except Exception:
            pass
        try:
            conn.close()
        except Exception:
            pass


def _translate(error: Exception) -> DatabaseError:
    message = str(error) or error.__class__.__name__
    if "constraint failed" in message.lower():
        return IntegrityError(message)
    return DatabaseError(message)


def _run(statements: list) -> list:
    conn = _connection()
    try:
        results = []
        for sql, args in statements:
            cursor = conn.cursor()
            cursor.execute(sql, tuple(args))
            results.append(Result(cursor))
        if conn.in_transaction:
            conn.commit()
        return results
    except Exception as e:
        _reset()
        raise _translate(e) from e


def execute(sql: str, args=()) -> Result:
    return _run([(sql, args)])[0]


def query(sql: str, args=()) -> list:
    return execute(sql, args).rows


def query_one(sql: str, args=()):
    rows = query(sql, args)
    return rows[0] if rows else None


def transaction(statements: list) -> list:
    """Run (sql, args) pairs in one transaction; on any error nothing is committed."""
    if not statements:
        return []
    return _run([("BEGIN", ()), *statements])[1:]
