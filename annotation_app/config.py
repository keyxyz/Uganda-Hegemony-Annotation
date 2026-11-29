"""
Deployment settings, all from environment variables. Study configuration (regions, models,
axes, system prompt, ...) lives in the database and is edited by admins — see services/catalog.py.

    SECRET_KEY              signs session cookies (required)
    ADMIN_USERNAME          initial admin account (default "admin")
    ADMIN_PASSWORD          initial admin password, or ADMIN_PASSWORD_HASH (a Werkzeug hash);
                            required; only used to create the first admin
    GROQ_API_KEY            model generation
    TURSO_DATABASE_URL      libsql://<db>-<org>.turso.io (required in production;
                            defaults to http://127.0.0.1:8080, i.e. `turso dev`)
    TURSO_AUTH_TOKEN        database token (not needed for `turso dev`)
    SESSION_COOKIE_SECURE   "true" = session cookie over HTTPS only (default: true in production)
    APP_ENV                 "production" also requires TURSO_DATABASE_URL (set in the Dockerfile)

Nothing is written to local disk: all data lives in the database.
"""

import os
from pathlib import Path

from werkzeug.security import generate_password_hash

BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIST_DIR = BASE_DIR.parent / "frontend" / "dist"  # built React app, served in production


def _env(name, default=""):
    return os.environ.get(name, default).strip()


IS_PRODUCTION = _env("APP_ENV").lower() == "production"

SECRET_KEY = _env("SECRET_KEY")
ADMIN_USERNAME = _env("ADMIN_USERNAME") or "admin"
_admin_password = _env("ADMIN_PASSWORD")
ADMIN_PASSWORD_HASH = _env("ADMIN_PASSWORD_HASH")
GROQ_API_KEY = _env("GROQ_API_KEY")
TURSO_DATABASE_URL = _env("TURSO_DATABASE_URL")
TURSO_AUTH_TOKEN = _env("TURSO_AUTH_TOKEN")
SESSION_COOKIE_SECURE = _env("SESSION_COOKIE_SECURE", "true" if IS_PRODUCTION else "false").lower() in ("1", "true", "yes", "on")

# Secrets are never defaulted: the app refuses to start without them.
_missing = [name for name, value in (
    ("SECRET_KEY", SECRET_KEY),
    ("ADMIN_PASSWORD (or ADMIN_PASSWORD_HASH)", _admin_password or ADMIN_PASSWORD_HASH),
    ("TURSO_DATABASE_URL", TURSO_DATABASE_URL if IS_PRODUCTION else "ok"),
) if not value]
if _missing:
    raise RuntimeError(f"Missing required environment variables: {', '.join(_missing)}")

if not TURSO_DATABASE_URL:
    TURSO_DATABASE_URL = "http://127.0.0.1:8080"
    print("⚠️  TURSO_DATABASE_URL not set — using a local `turso dev` server at http://127.0.0.1:8080.")

if not ADMIN_PASSWORD_HASH:
    ADMIN_PASSWORD_HASH = generate_password_hash(_admin_password)
if not GROQ_API_KEY:
    print("⚠️  GROQ_API_KEY not set — model generation will fail.")
