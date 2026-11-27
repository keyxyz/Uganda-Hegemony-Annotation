"""
User accounts (admins and annotators), stored in the same SQLite file as annotations.

Admins create annotator accounts; there is no self-signup. Annotators complete their
demographic profile on first login. An initial admin (ADMIN_USERNAME / ADMIN_PASSWORD
environment variables) is created on startup if no admin account exists yet.
"""

import json
import re
import sqlite3
from contextlib import closing

from werkzeug.security import check_password_hash, generate_password_hash

from annotation_db import connect
from config import BASE_DIR, KEYS, PROFILE_FIELDS, REGIONS
from storage import now_iso

ROLES = ("admin", "annotator")
USERNAME_RE = re.compile(r"^[A-Za-z0-9_.-]{3,40}$")
MIN_PASSWORD_LENGTH = 8


def _init():
    with closing(connect()) as conn, conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                username TEXT PRIMARY KEY COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'annotator',
                region TEXT,
                onboarded INTEGER NOT NULL DEFAULT 1,
                active INTEGER NOT NULL DEFAULT 1,
                must_change_password INTEGER NOT NULL DEFAULT 1,
                profile_json TEXT,
                profile_completed_at TEXT,
                created_at TEXT NOT NULL,
                created_by TEXT,
                last_login_at TEXT
            )
            """
        )
        has_admin = conn.execute("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1").fetchone()
        if not has_admin and KEYS.get("ADMIN_USERNAME") and KEYS.get("ADMIN_PASSWORD_HASH"):
            conn.execute(
                """
                INSERT OR IGNORE INTO users
                    (username, password_hash, role, region, onboarded, must_change_password, created_at, created_by)
                VALUES (?, ?, 'admin', NULL, 1, 0, ?, 'bootstrap')
                """,
                (KEYS["ADMIN_USERNAME"], KEYS["ADMIN_PASSWORD_HASH"], now_iso()),
            )
    _import_legacy_annotators()


def _import_legacy_annotators():
    """One-time import of self-signup accounts from the old annotators.json file(s)."""
    for path in (BASE_DIR / "annotators.json", BASE_DIR.parent / "annotators.json"):
        if not path.exists():
            continue
        try:
            legacy = json.loads(path.read_text(encoding="utf-8")) or []
        except (OSError, json.JSONDecodeError):
            continue
        with closing(connect()) as conn, conn:
            for u in legacy:
                if not u.get("username") or not u.get("password"):
                    continue
                profile = {f: u.get(f, "") for f in PROFILE_FIELDS}
                complete = all(str(v).strip() for v in profile.values())
                conn.execute(
                    """
                    INSERT OR IGNORE INTO users
                        (username, password_hash, role, region, onboarded, must_change_password,
                         profile_json, profile_completed_at, created_at, created_by)
                    VALUES (?, ?, 'annotator', ?, 1, 0, ?, ?, ?, 'annotators.json')
                    """,
                    (u["username"], u["password"],
                     u.get("region") if u.get("region") in REGIONS else None,
                     json.dumps(profile, ensure_ascii=False),
                     u.get("created_at") if complete else None,
                     u.get("created_at") or now_iso()),
                )
        path.rename(path.with_suffix(".json.imported"))


def _row_to_user(row) -> dict:
    if not row:
        return None
    user = dict(row)
    user.pop("password_hash", None)
    user["profile"] = json.loads(user.pop("profile_json") or "{}")
    for flag in ("onboarded", "active", "must_change_password"):
        user[flag] = bool(user[flag])
    user["profile_complete"] = user["role"] == "admin" or bool(user.get("profile_completed_at"))
    return user


def get_user(username: str):
    with closing(connect()) as conn:
        row = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
    return _row_to_user(row)


def list_users() -> list:
    with closing(connect()) as conn:
        rows = conn.execute("SELECT * FROM users ORDER BY role, username COLLATE NOCASE").fetchall()
    return [_row_to_user(r) for r in rows]


def authenticate(username: str, password: str):
    with closing(connect()) as conn, conn:
        row = conn.execute("SELECT * FROM users WHERE username = ?", (username.strip(),)).fetchone()
        if not row or not row["active"] or not check_password_hash(row["password_hash"], password):
            return None
        conn.execute("UPDATE users SET last_login_at = ? WHERE username = ?", (now_iso(), row["username"]))
    return get_user(row["username"])


def _validate_password(password: str):
    if len(password or "") < MIN_PASSWORD_LENGTH:
        raise ValueError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters.")


def _validate_region(role: str, region):
    if role == "annotator" and region not in REGIONS:
        raise ValueError(f"Region must be one of: {', '.join(REGIONS)}.")
    if role == "admin" and region not in (None, "", *REGIONS):
        raise ValueError("Invalid region.")


def create_user(username, password, role, region, onboarded, created_by) -> dict:
    username = (username or "").strip()
    if not USERNAME_RE.match(username):
        raise ValueError("Username must be 3–40 characters: letters, digits, '.', '_' or '-'.")
    if role not in ROLES:
        raise ValueError("Role must be 'admin' or 'annotator'.")
    _validate_region(role, region)
    _validate_password(password)
    try:
        with closing(connect()) as conn, conn:
            conn.execute(
                """
                INSERT INTO users
                    (username, password_hash, role, region, onboarded, must_change_password, created_at, created_by)
                VALUES (?, ?, ?, ?, ?, 1, ?, ?)
                """,
                (username, generate_password_hash(password), role, region or None,
                 int(bool(onboarded)), now_iso(), created_by),
            )
    except sqlite3.IntegrityError:
        raise ValueError("That username is already taken.")
    return get_user(username)


def update_user(username, *, region=None, role=None, onboarded=None, active=None, password=None) -> dict:
    user = get_user(username)
    if not user:
        raise LookupError("User not found.")
    sets, params = [], []
    new_role = role if role is not None else user["role"]
    if role is not None:
        if role not in ROLES:
            raise ValueError("Role must be 'admin' or 'annotator'.")
        sets.append("role = ?"); params.append(role)
    if region is not None or role is not None:
        new_region = region if region is not None else user["region"]
        _validate_region(new_role, new_region)
        sets.append("region = ?"); params.append(new_region or None)
    if onboarded is not None:
        sets.append("onboarded = ?"); params.append(int(bool(onboarded)))
    if active is not None:
        sets.append("active = ?"); params.append(int(bool(active)))
    if password is not None:
        _validate_password(password)
        sets += ["password_hash = ?", "must_change_password = 1"]
        params.append(generate_password_hash(password))
    if sets:
        with closing(connect()) as conn, conn:
            conn.execute(f"UPDATE users SET {', '.join(sets)} WHERE username = ?", (*params, user["username"]))
    return get_user(user["username"])


def change_own_password(username, current_password, new_password):
    with closing(connect()) as conn:
        row = conn.execute("SELECT password_hash FROM users WHERE username = ?", (username,)).fetchone()
    if not row or not check_password_hash(row["password_hash"], current_password or ""):
        raise ValueError("Current password is incorrect.")
    _validate_password(new_password)
    with closing(connect()) as conn, conn:
        conn.execute(
            "UPDATE users SET password_hash = ?, must_change_password = 0 WHERE username = ?",
            (generate_password_hash(new_password), username),
        )


def save_profile(username, profile: dict) -> dict:
    clean = {}
    for field, (label, options) in PROFILE_FIELDS.items():
        value = str((profile or {}).get(field) or "").strip()
        if not value:
            raise ValueError(f"{label} is required.")
        if options and value not in options:
            raise ValueError(f"Invalid value for {label}.")
        clean[field] = value[:200]
    with closing(connect()) as conn, conn:
        conn.execute(
            "UPDATE users SET profile_json = ?, profile_completed_at = COALESCE(profile_completed_at, ?) WHERE username = ?",
            (json.dumps(clean, ensure_ascii=False), now_iso(), username),
        )
    return get_user(username)


def delete_user(username):
    with closing(connect()) as conn, conn:
        cur = conn.execute("DELETE FROM users WHERE username = ?", (username,))
        return cur.rowcount > 0


def count_admins() -> int:
    with closing(connect()) as conn:
        return conn.execute("SELECT COUNT(*) FROM users WHERE role = 'admin' AND active = 1").fetchone()[0]


_init()
