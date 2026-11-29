"""
User accounts (admins and annotators), stored in the Turso database (see db.py).

Admins create annotator accounts; there is no self-signup. Annotators complete their
demographic profile on first login. An initial admin (ADMIN_USERNAME / ADMIN_PASSWORD
environment variables) is created on startup if no admin account exists yet.
"""

import json
import re

from werkzeug.security import check_password_hash, generate_password_hash

import catalog
import db
from config import KEYS
from storage import now_iso

ROLES = ("admin", "annotator")
USERNAME_RE = re.compile(r"^[A-Za-z0-9_.-]{3,40}$")
MIN_PASSWORD_LENGTH = 8


def _init():
    db.execute(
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
    has_admin = db.query_one("SELECT 1 AS x FROM users WHERE role = 'admin' LIMIT 1")
    if not has_admin and KEYS.get("ADMIN_USERNAME") and KEYS.get("ADMIN_PASSWORD_HASH"):
        db.execute(
            """
            INSERT OR IGNORE INTO users
                (username, password_hash, role, region, onboarded, must_change_password, created_at, created_by)
            VALUES (?, ?, 'admin', NULL, 1, 0, ?, 'bootstrap')
            """,
            (KEYS["ADMIN_USERNAME"], KEYS["ADMIN_PASSWORD_HASH"], now_iso()),
        )


def _row_to_user(row) -> dict:
    if not row:
        return None
    user = dict(row)
    user.pop("password_hash", None)
    user["profile"] = json.loads(user.pop("profile_json") or "{}")
    for flag in ("onboarded", "active", "must_change_password"):
        user[flag] = bool(user[flag])
    # Complete = every *currently configured* profile question is answered, so questions an
    # admin adds later are asked at the annotator's next login.
    fields = catalog.get_settings()["profile_fields"]
    user["profile_complete"] = user["role"] == "admin" or all(
        str(user["profile"].get(f["key"]) or "").strip() for f in fields
    )
    return user


def get_user(username: str):
    return _row_to_user(db.query_one("SELECT * FROM users WHERE username = ?", (username,)))


def list_users() -> list:
    return [_row_to_user(r) for r in db.query("SELECT * FROM users ORDER BY role, username COLLATE NOCASE")]


def authenticate(username: str, password: str):
    row = db.query_one("SELECT * FROM users WHERE username = ?", (username.strip(),))
    if not row or not row["active"] or not check_password_hash(row["password_hash"], password):
        return None
    db.execute("UPDATE users SET last_login_at = ? WHERE username = ?", (now_iso(), row["username"]))
    return get_user(row["username"])


def _validate_password(password: str):
    if len(password or "") < MIN_PASSWORD_LENGTH:
        raise ValueError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters.")


def _validate_region(role: str, region):
    regions = catalog.active_region_names()
    if role == "annotator" and region not in regions:
        if not regions:
            raise ValueError("Add a region under Admin > Regions before creating annotators.")
        raise ValueError(f"Region must be one of: {', '.join(regions)}.")
    if role == "admin" and region not in (None, "", *regions):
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
        db.execute(
            """
            INSERT INTO users
                (username, password_hash, role, region, onboarded, must_change_password, created_at, created_by)
            VALUES (?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (username, generate_password_hash(password), role, region or None,
             int(bool(onboarded)), now_iso(), created_by),
        )
    except db.IntegrityError:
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
        db.execute(f"UPDATE users SET {', '.join(sets)} WHERE username = ?", (*params, user["username"]))
    return get_user(user["username"])


def change_own_password(username, current_password, new_password):
    row = db.query_one("SELECT password_hash FROM users WHERE username = ?", (username,))
    if not row or not check_password_hash(row["password_hash"], current_password or ""):
        raise ValueError("Current password is incorrect.")
    _validate_password(new_password)
    db.execute(
        "UPDATE users SET password_hash = ?, must_change_password = 0 WHERE username = ?",
        (generate_password_hash(new_password), username),
    )


def save_profile(username, profile: dict) -> dict:
    clean = {}
    for field in catalog.get_settings()["profile_fields"]:
        value = str((profile or {}).get(field["key"]) or "").strip()
        if not value:
            raise ValueError(f"{field['label']} is required.")
        if field["options"] and value not in field["options"]:
            raise ValueError(f"Invalid value for {field['label']}.")
        clean[field["key"]] = value[:200]
    db.execute(
        "UPDATE users SET profile_json = ?, profile_completed_at = COALESCE(profile_completed_at, ?) WHERE username = ?",
        (json.dumps(clean, ensure_ascii=False), now_iso(), username),
    )
    return get_user(username)


def delete_user(username):
    return db.execute("DELETE FROM users WHERE username = ?", (username,)).rowcount > 0


def count_admins() -> int:
    return db.query_one("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1")["n"]


_init()
