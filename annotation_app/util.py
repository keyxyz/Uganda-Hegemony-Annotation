"""Small helpers shared across the backend."""

import json
import re
from datetime import datetime, timezone


def now_iso() -> str:
    """UTC timestamp without a zone suffix (the frontend treats these as UTC)."""
    return datetime.now(timezone.utc).replace(tzinfo=None).isoformat()


def slugify(text) -> str:
    return re.sub(r"_+", "_", re.sub(r"[^a-z0-9]+", "_", str(text or "").lower())).strip("_")[:40]


def loads(value, default):
    """Parse a JSON column, falling back to `default` for empty or broken values."""
    try:
        parsed = json.loads(value) if value else default
    except (TypeError, json.JSONDecodeError):
        return default
    return parsed if isinstance(parsed, type(default)) else default


def dumps(value) -> str:
    return json.dumps(value, ensure_ascii=False)
