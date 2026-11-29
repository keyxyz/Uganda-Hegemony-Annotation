"""
User accounts. Admins create accounts (no self-signup); annotators set their own password
and answer the configured profile questions on first login.
"""

import re

from werkzeug.security import check_password_hash, generate_password_hash

import config
import db
from errors import bad_request, conflict, not_found
from services import catalog
from util import dumps, loads, now_iso

USERNAME_RE = re.compile(r"^[A-Za-z0-9_.-]{3,40}$")
MIN_PASSWORD_LENGTH = 8

_SELECT = """
    SELECT u.*, r.name AS region
    FROM users u LEFT JOIN regions r ON r.id = u.region_id
"""


def _public(row) -> dict | None:
    """A user as the API returns it (no password hash)."""
    if not row:
        return None
    user = {k: v for k, v in row.items() if k != "password_hash"}
    for flag in ("onboarded", "active", "must_change_password"):
        user[flag] = bool(user[flag])
    user["profile"] = loads(user["profile"], {})
    # Complete = every *currently configured* question is answered, so questions added
    # later are asked at the annotator's next login.
    fields = catalog.settings()["profile_fields"]
    user["profile_complete"] = user["role"] == "admin" or all(
        str(user["profile"].get(f["key"]) or "").strip() for f in fields
    )
    user["onboarding_done"] = user["role"] == "admin" or (user["profile_complete"] and not user["must_change_password"])
    user["can_peer_review"] = user["role"] == "admin" or user["onboarded"]
    return user


def get(user_id) -> dict | None:
    return _public(db.query_one(f"{_SELECT} WHERE u.id = ?", (user_id,)))


def list_all() -> list:
    rows = db.query(
        """
        SELECT u.*, r.name AS region,
               (SELECT COUNT(*) FROM annotations a WHERE a.annotator_id = u.id) AS annotation_count
        FROM users u LEFT JOIN regions r ON r.id = u.region_id
        ORDER BY u.role, u.username COLLATE NOCASE
        """
    )
    return [_public(r) for r in rows]


def ensure_bootstrap_admin():
    if not db.query_one("SELECT 1 AS x FROM users WHERE role = 'admin' LIMIT 1"):
        db.execute(
            """
            INSERT OR IGNORE INTO users (username, password_hash, role, onboarded, must_change_password, created_at)
            VALUES (?, ?, 'admin', 1, 0, ?)
            """,
            (config.ADMIN_USERNAME, config.ADMIN_PASSWORD_HASH, now_iso()),
        )


def authenticate(username: str, password: str) -> dict | None:
    row = db.query_one("SELECT id, password_hash, active FROM users WHERE username = ?", (username.strip(),))
    if not row or not row["active"] or not check_password_hash(row["password_hash"], password):
        return None
    db.execute("UPDATE users SET last_login_at = ? WHERE id = ?", (now_iso(), row["id"]))
    return get(row["id"])


def _password(password: str) -> str:
    if len(password or "") < MIN_PASSWORD_LENGTH:
        raise bad_request(f"Password must be at least {MIN_PASSWORD_LENGTH} characters.")
    return generate_password_hash(password)


def create(data: dict, created_by: int) -> dict:
    username = (data["username"] or "").strip()
    if not USERNAME_RE.match(username):
        raise bad_request("Username must be 3–40 characters: letters, digits, '.', '_' or '-'.")
    region_id = catalog.require_active_region(data.get("region_id"), data["role"])
    try:
        result = db.execute(
            """
            INSERT INTO users (username, password_hash, role, region_id, onboarded, must_change_password,
                               created_at, created_by)
            VALUES (?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (username, _password(data["password"]), data["role"], region_id, int(data["onboarded"]),
             now_iso(), created_by),
        )
    except db.IntegrityError:
        raise conflict("That username is already taken.")
    return get(result.lastrowid)


def count_active_admins() -> int:
    return db.query_one("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1")["n"]


def update(user_id: int, data: dict, acting_user_id: int) -> dict:
    user = get(user_id)
    if not user:
        raise not_found("User")
    role = data.get("role", user["role"])
    demoting = role != "admin" or data.get("active") is False
    if user["role"] == "admin" and demoting:
        if user_id == acting_user_id:
            raise bad_request("You can't deactivate or demote your own account.")
        if count_active_admins() <= 1:
            raise bad_request("You can't remove the last active admin.")

    sets, params = [], []
    if "role" in data:
        sets.append("role = ?"); params.append(role)
    if "region_id" in data or "role" in data:
        region_id = data["region_id"] if "region_id" in data else user["region_id"]
        sets.append("region_id = ?"); params.append(catalog.require_active_region(region_id, role))
    if "onboarded" in data:
        sets.append("onboarded = ?"); params.append(int(data["onboarded"]))
    if "active" in data:
        sets.append("active = ?"); params.append(int(data["active"]))
    if data.get("password"):
        sets += ["password_hash = ?", "must_change_password = 1"]; params.append(_password(data["password"]))
    if sets:
        db.execute(f"UPDATE users SET {', '.join(sets)} WHERE id = ?", (*params, user_id))
    return get(user_id)


def delete(user_id: int, acting_user_id: int):
    user = get(user_id)
    if not user:
        raise not_found("User")
    if user_id == acting_user_id:
        raise bad_request("You can't delete your own account.")
    if user["role"] == "admin" and count_active_admins() <= 1:
        raise bad_request("You can't delete the last admin.")
    if db.query_one("SELECT 1 AS x FROM annotations WHERE annotator_id = ? LIMIT 1", (user_id,)):
        raise conflict("This user has annotations; deactivate the account instead of deleting it.")
    db.transaction([
        ("DELETE FROM peer_review_members WHERE user_id = ?", (user_id,)),
        ("DELETE FROM peer_review_assignments WHERE reviewer_id = ?", (user_id,)),
        ("DELETE FROM users WHERE id = ?", (user_id,)),
    ])


def change_own_password(user_id: int, current: str, new: str) -> dict:
    row = db.query_one("SELECT password_hash FROM users WHERE id = ?", (user_id,))
    if not row or not check_password_hash(row["password_hash"], current or ""):
        raise bad_request("Current password is incorrect.")
    db.execute("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?", (_password(new), user_id))
    return get(user_id)


def save_profile(user_id: int, answers: dict) -> dict:
    clean = {}
    for field in catalog.settings()["profile_fields"]:
        value = str(answers.get(field["key"]) or "").strip()
        if not value:
            raise bad_request(f"{field['label']} is required.")
        if field["options"] and value not in field["options"]:
            raise bad_request(f"Invalid value for {field['label']}.")
        clean[field["key"]] = value[:200]
    db.execute("UPDATE users SET profile = ? WHERE id = ?", (dumps(clean), user_id))
    return get(user_id)
