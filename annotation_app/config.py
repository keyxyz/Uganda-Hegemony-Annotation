import os
from pathlib import Path

from werkzeug.security import generate_password_hash

BASE_DIR = Path(__file__).resolve().parent

# Built React app (see ../frontend). Flask serves it in production.
FRONTEND_DIST_DIR = BASE_DIR.parent / "frontend" / "dist"

# Study configuration (regions, models, axes, system prompt, profile questions, peer-review
# groups, ...) lives in the database and is edited by admins in the app — see catalog.py.

# ============================================================ environment
# All secrets and deployment settings come from environment variables:
#
#   FLASK_SECRET_KEY        signs session cookies (required in production)
#   ADMIN_USERNAME          initial admin account (default "admin")
#   ADMIN_PASSWORD          initial admin password (or ADMIN_PASSWORD_HASH, a Werkzeug hash);
#                           required in production; only used to create the first admin
#   GROQ_API_KEY            model generation
#   TURSO_DATABASE_URL      Turso/libSQL database URL, e.g. libsql://<db>-<org>.turso.io
#                           (required in production; defaults to http://127.0.0.1:8080, i.e. `turso dev`)
#   TURSO_AUTH_TOKEN        Turso database token (not needed for `turso dev`)
#   SESSION_COOKIE_SECURE   "true" to send the session cookie over HTTPS only (default: true in production)
#   APP_ENV                 "production" to enforce the required settings (set in the Dockerfile)
#
# Nothing is written to local disk: all data lives in the Turso database.

IS_PRODUCTION = os.environ.get("APP_ENV", "").strip().lower() == "production"


def _env_flag(name, default):
	value = os.environ.get(name)
	return default if value is None else value.strip().lower() in ("1", "true", "yes", "on")


TURSO_DATABASE_URL = os.environ.get("TURSO_DATABASE_URL", "").strip()
TURSO_AUTH_TOKEN = os.environ.get("TURSO_AUTH_TOKEN", "").strip()
if not TURSO_DATABASE_URL:
	if IS_PRODUCTION:
		raise RuntimeError("Missing required environment variable: TURSO_DATABASE_URL")
	TURSO_DATABASE_URL = "http://127.0.0.1:8080"
	print("⚠️  TURSO_DATABASE_URL not set — using a local `turso dev` server at http://127.0.0.1:8080.")
SESSION_COOKIE_SECURE = _env_flag("SESSION_COOKIE_SECURE", IS_PRODUCTION)


def _load_keys():
	secret = os.environ.get("FLASK_SECRET_KEY", "")
	admin_password = os.environ.get("ADMIN_PASSWORD", "")
	admin_hash = os.environ.get("ADMIN_PASSWORD_HASH", "")
	groq_key = os.environ.get("GROQ_API_KEY", "")

	if IS_PRODUCTION:
		missing = [name for name, value in (
			("FLASK_SECRET_KEY", secret),
			("ADMIN_PASSWORD (or ADMIN_PASSWORD_HASH)", admin_password or admin_hash),
		) if not value]
		if missing:
			raise RuntimeError(f"Missing required environment variables: {', '.join(missing)}")
	else:
		if not secret:
			secret = "local-dev-secret-key"
			print("⚠️  FLASK_SECRET_KEY not set — using an insecure development key.")
		if not (admin_password or admin_hash):
			admin_password = "admin"
			print("⚠️  ADMIN_PASSWORD not set — the initial admin login is admin / admin.")
	if not groq_key:
		print("⚠️  GROQ_API_KEY not set — model generation will fail.")

	return {
		"FLASK_SECRET_KEY": secret,
		"ADMIN_USERNAME": os.environ.get("ADMIN_USERNAME") or "admin",
		"ADMIN_PASSWORD_HASH": admin_hash or generate_password_hash(admin_password),
		"GROQ_API_KEY": groq_key,
	}


KEYS = _load_keys()
