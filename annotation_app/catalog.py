"""
Everything the study team configures in the app (nothing study-specific is hard-coded):

    regions              where annotators come from; annotations and peer review are grouped by region
    models               the LLMs annotators query (label shown to annotators + provider model id)
    axes                 axes of hegemony annotators tag, with their reference text
    mechanisms           cross-cutting mechanisms shown on the reference page
    settings             system prompt, ground-truth length, profile questions, pinned examples
    peer_review_groups   per region: which annotators peer-review each other, and how much

All tables start empty; admins fill them in from the Admin > Configuration pages.
Reads are cached briefly in-process; every write clears the cache.
"""

import json
import re
import threading
import time

import db
from storage import now_iso

KEY_RE = re.compile(r"^[a-z0-9][a-z0-9_]{1,39}$")
CACHE_SECONDS = 15

DEFAULT_SETTINGS = {
    "system_prompt": "",
    "ground_truth_min_words": 0,
    "ground_truth_max_words": 0,
    "profile_fields": [],          # [{"key", "label", "options": [..]}]; empty options = free text
    "example_annotation_ids": [],  # pinned on the Examples page; empty = latest complete annotations
}


# ============================================================ schema

def _init():
    db.transaction([
        ("""
            CREATE TABLE IF NOT EXISTS regions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE COLLATE NOCASE,
                active INTEGER NOT NULL DEFAULT 1,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
        """, ()),
        ("""
            CREATE TABLE IF NOT EXISTS models (
                key TEXT PRIMARY KEY,
                label TEXT NOT NULL,
                provider_model TEXT NOT NULL,
                params_json TEXT NOT NULL DEFAULT '{}',
                active INTEGER NOT NULL DEFAULT 1,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
        """, ()),
        ("""
            CREATE TABLE IF NOT EXISTS axes (
                key TEXT PRIMARY KEY,
                label TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                look_for_json TEXT NOT NULL DEFAULT '[]',
                example TEXT NOT NULL DEFAULT '',
                active INTEGER NOT NULL DEFAULT 1,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
        """, ()),
        ("""
            CREATE TABLE IF NOT EXISTS mechanisms (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                sort_order INTEGER NOT NULL DEFAULT 0
            )
        """, ()),
        ("""
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL,
                updated_at TEXT,
                updated_by TEXT
            )
        """, ()),
        ("""
            CREATE TABLE IF NOT EXISTS peer_review_groups (
                region TEXT PRIMARY KEY COLLATE NOCASE,
                seed TEXT NOT NULL,
                quotas_json TEXT NOT NULL DEFAULT '{}',
                updated_at TEXT
            )
        """, ()),
    ])


# ============================================================ cache

_cache = {}
_cache_lock = threading.Lock()


def _cached(name, loader):
    now = time.monotonic()
    with _cache_lock:
        hit = _cache.get(name)
        if hit and now - hit[0] < CACHE_SECONDS:
            return hit[1]
    value = loader()
    with _cache_lock:
        _cache[name] = (now, value)
    return value


def _invalidate():
    with _cache_lock:
        _cache.clear()


def _bool(row, *fields):
    for f in fields:
        row[f] = bool(row[f])
    return row


def _clean_text(value, label, required=True, max_len=2000):
    text = str(value or "").strip()
    if required and not text:
        raise ValueError(f"{label} is required.")
    return text[:max_len]


def _clean_key(value, label="Key"):
    key = str(value or "").strip().lower()
    if not KEY_RE.match(key):
        raise ValueError(f"{label} must be 2–40 characters: lowercase letters, digits and '_' (starting with a letter or digit).")
    return key


def slugify(text):
    return re.sub(r"_+", "_", re.sub(r"[^a-z0-9]+", "_", str(text or "").lower())).strip("_")[:40]


def _next_order(table):
    row = db.query_one(f"SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM {table}")
    return row["n"]


# ============================================================ regions

def list_regions(include_inactive=True):
    rows = _cached("regions", lambda: [_bool(r, "active") for r in db.query(
        "SELECT * FROM regions ORDER BY sort_order, name COLLATE NOCASE")])
    return rows if include_inactive else [r for r in rows if r["active"]]


def active_region_names():
    return [r["name"] for r in list_regions(include_inactive=False)]


def get_region(region_id):
    return next((r for r in list_regions() if r["id"] == int(region_id)), None)


def create_region(name):
    name = _clean_text(name, "Region name", max_len=80)
    try:
        db.execute("INSERT INTO regions (name, sort_order, created_at) VALUES (?, ?, ?)",
                   (name, _next_order("regions"), now_iso()))
    except db.IntegrityError:
        raise ValueError("A region with that name already exists.")
    _invalidate()


def update_region(region_id, data):
    region = get_region(region_id)
    if not region:
        raise LookupError("Region not found.")
    statements = []
    if "name" in data:
        new = _clean_text(data["name"], "Region name", max_len=80)
        if new != region["name"]:
            if any(r["name"].casefold() == new.casefold() and r["id"] != region["id"] for r in list_regions()):
                raise ValueError("A region with that name already exists.")
            old = region["name"]
            # Renaming updates every place the region name is stored.
            statements += [
                ("UPDATE regions SET name = ? WHERE id = ?", (new, region["id"])),
                ("UPDATE users SET region = ? WHERE region = ?", (new, old)),
                ("UPDATE annotations SET region = ?, record_json = json_set(record_json, '$.region', ?) WHERE region = ?",
                 (new, new, old)),
                ("UPDATE peer_reviews SET reviewer_region = ? WHERE reviewer_region = ?", (new, old)),
                ("UPDATE peer_review_groups SET region = ? WHERE region = ?", (new, old)),
                ("DELETE FROM peer_review_assignments WHERE region = ?", (old.casefold(),)),
            ]
    if "active" in data:
        statements.append(("UPDATE regions SET active = ? WHERE id = ?", (int(bool(data["active"])), region["id"])))
    if "sort_order" in data:
        statements.append(("UPDATE regions SET sort_order = ? WHERE id = ?", (int(data["sort_order"]), region["id"])))
    if statements:
        db.transaction(statements)
        _invalidate()


def region_usage(name):
    users = db.query_one("SELECT COUNT(*) AS n FROM users WHERE region = ?", (name,))["n"]
    annotations = db.query_one("SELECT COUNT(*) AS n FROM annotations WHERE region = ?", (name,))["n"]
    return {"users": users, "annotations": annotations}


def delete_region(region_id):
    region = get_region(region_id)
    if not region:
        raise LookupError("Region not found.")
    usage = region_usage(region["name"])
    if usage["users"] or usage["annotations"]:
        raise ValueError("This region has users or annotations; deactivate it instead of deleting it.")
    db.transaction([
        ("DELETE FROM regions WHERE id = ?", (region["id"],)),
        ("DELETE FROM peer_review_groups WHERE region = ?", (region["name"],)),
    ])
    _invalidate()


# ============================================================ models

def _model_row(r):
    _bool(r, "active")
    r["params"] = json.loads(r.pop("params_json") or "{}")
    return r


def list_models(include_inactive=True):
    rows = _cached("models", lambda: [_model_row(r) for r in db.query(
        "SELECT * FROM models ORDER BY sort_order, label COLLATE NOCASE")])
    return rows if include_inactive else [r for r in rows if r["active"]]


def get_model(key):
    return next((m for m in list_models() if m["key"] == key), None)


def _clean_params(value):
    if value in (None, ""):
        return {}
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except json.JSONDecodeError:
            raise ValueError("Extra request parameters must be valid JSON, e.g. {\"temperature\": 0.7}.")
    if not isinstance(value, dict):
        raise ValueError("Extra request parameters must be a JSON object.")
    if {"model", "messages"} & set(value):
        raise ValueError("Extra request parameters can't override 'model' or 'messages'.")
    return value


def create_model(data):
    label = _clean_text(data.get("label"), "Label", max_len=80)
    key = _clean_key(data.get("key") or slugify(label), "Model key")
    provider = _clean_text(data.get("provider_model"), "Provider model id", max_len=200)
    params = _clean_params(data.get("params"))
    try:
        db.execute(
            "INSERT INTO models (key, label, provider_model, params_json, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (key, label, provider, json.dumps(params), _next_order("models"), now_iso()),
        )
    except db.IntegrityError:
        raise ValueError(f"A model with key '{key}' already exists.")
    _invalidate()


def update_model(key, data):
    if not get_model(key):
        raise LookupError("Model not found.")
    sets, params = [], []
    if "label" in data:
        sets.append("label = ?"); params.append(_clean_text(data["label"], "Label", max_len=80))
    if "provider_model" in data:
        sets.append("provider_model = ?"); params.append(_clean_text(data["provider_model"], "Provider model id", max_len=200))
    if "params" in data:
        sets.append("params_json = ?"); params.append(json.dumps(_clean_params(data["params"])))
    if "active" in data:
        sets.append("active = ?"); params.append(int(bool(data["active"])))
    if "sort_order" in data:
        sets.append("sort_order = ?"); params.append(int(data["sort_order"]))
    if sets:
        db.execute(f"UPDATE models SET {', '.join(sets)} WHERE key = ?", (*params, key))
        _invalidate()


def delete_model(key, used):
    if not get_model(key):
        raise LookupError("Model not found.")
    if used:
        raise ValueError("Annotations include this model's outputs; deactivate it instead of deleting it.")
    db.execute("DELETE FROM models WHERE key = ?", (key,))
    _invalidate()


# ============================================================ axes & mechanisms

def _axis_row(r):
    _bool(r, "active")
    r["look_for"] = json.loads(r.pop("look_for_json") or "[]")
    return r


def list_axes(include_inactive=True):
    rows = _cached("axes", lambda: [_axis_row(r) for r in db.query(
        "SELECT * FROM axes ORDER BY sort_order, label COLLATE NOCASE")])
    return rows if include_inactive else [r for r in rows if r["active"]]


def active_axis_keys():
    return [a["key"] for a in list_axes(include_inactive=False)]


def get_axis(key):
    return next((a for a in list_axes() if a["key"] == key), None)


def _clean_look_for(value):
    if isinstance(value, str):
        value = value.splitlines()
    return [str(v).strip()[:500] for v in (value or []) if str(v).strip()][:30]


def _axis_values(data, key=None):
    label = _clean_text(data.get("label"), "Label", max_len=200)
    return {
        "key": key or _clean_key(data.get("key") or slugify(label), "Axis key"),
        "label": label,
        "description": _clean_text(data.get("description"), "Description", required=False, max_len=5000),
        "look_for_json": json.dumps(_clean_look_for(data.get("look_for")), ensure_ascii=False),
        "example": _clean_text(data.get("example"), "Example", required=False, max_len=3000),
    }


def create_axis(data):
    v = _axis_values(data)
    try:
        db.execute(
            "INSERT INTO axes (key, label, description, look_for_json, example, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (v["key"], v["label"], v["description"], v["look_for_json"], v["example"], _next_order("axes"), now_iso()),
        )
    except db.IntegrityError:
        raise ValueError(f"An axis with key '{v['key']}' already exists.")
    _invalidate()


def update_axis(key, data):
    axis = get_axis(key)
    if not axis:
        raise LookupError("Axis not found.")
    sets, params = [], []
    text_fields = {"label", "description", "look_for", "example"} & set(data)
    if text_fields:
        merged = {**axis, **data}
        v = _axis_values(merged, key=key)
        sets += ["label = ?", "description = ?", "look_for_json = ?", "example = ?"]
        params += [v["label"], v["description"], v["look_for_json"], v["example"]]
    if "active" in data:
        sets.append("active = ?"); params.append(int(bool(data["active"])))
    if "sort_order" in data:
        sets.append("sort_order = ?"); params.append(int(data["sort_order"]))
    if sets:
        db.execute(f"UPDATE axes SET {', '.join(sets)} WHERE key = ?", (*params, key))
        _invalidate()


def delete_axis(key, used):
    if not get_axis(key):
        raise LookupError("Axis not found.")
    if used:
        raise ValueError("Annotations have tagged this axis; deactivate it instead of deleting it.")
    db.execute("DELETE FROM axes WHERE key = ?", (key,))
    _invalidate()


def list_mechanisms():
    return _cached("mechanisms", lambda: db.query("SELECT * FROM mechanisms ORDER BY sort_order, id"))


def replace_mechanisms(items):
    """Replace the whole mechanisms list (it's edited as one list)."""
    clean = []
    for i, item in enumerate(items or []):
        name = _clean_text((item or {}).get("name"), f"Mechanism {i + 1} name", max_len=200)
        clean.append((name, _clean_text(item.get("description"), "Description", required=False, max_len=2000)))
    db.transaction([
        ("DELETE FROM mechanisms", ()),
        *[("INSERT INTO mechanisms (name, description, sort_order) VALUES (?, ?, ?)", (n, d, i)) for i, (n, d) in enumerate(clean)],
    ])
    _invalidate()


def import_framework(data):
    """Bulk import {"axes": [...], "mechanisms": [...]}: axes are added or updated by key."""
    axes = data.get("axes") or []
    statements = []
    existing = {a["key"] for a in list_axes()}
    order = _next_order("axes")
    for i, item in enumerate(axes):
        try:
            v = _axis_values(item or {})
        except ValueError as e:
            raise ValueError(f"Axis {i + 1}: {e}")
        if v["key"] in existing:
            statements.append((
                "UPDATE axes SET label = ?, description = ?, look_for_json = ?, example = ? WHERE key = ?",
                (v["label"], v["description"], v["look_for_json"], v["example"], v["key"]),
            ))
        else:
            statements.append((
                "INSERT INTO axes (key, label, description, look_for_json, example, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (v["key"], v["label"], v["description"], v["look_for_json"], v["example"], order, now_iso()),
            ))
            existing.add(v["key"])
            order += 1
    if statements:
        db.transaction(statements)
    if "mechanisms" in data:
        replace_mechanisms(data.get("mechanisms"))
    _invalidate()
    return {"axes": len(axes), "mechanisms": len(data.get("mechanisms") or [])}


# ============================================================ settings

def get_settings():
    def load():
        values = dict(DEFAULT_SETTINGS)
        for row in db.query("SELECT key, value_json FROM settings"):
            if row["key"] in DEFAULT_SETTINGS:
                try:
                    values[row["key"]] = json.loads(row["value_json"])
                except json.JSONDecodeError:
                    pass
        return values
    return dict(_cached("settings", load))


def _clean_profile_fields(value):
    fields, seen = [], set()
    for i, item in enumerate(value or []):
        label = _clean_text((item or {}).get("label"), f"Question {i + 1}", max_len=200)
        key = _clean_key(item.get("key") or slugify(label), f"Question {i + 1} key")
        if key in seen:
            raise ValueError(f"Two profile questions share the key '{key}'.")
        seen.add(key)
        options = item.get("options") or []
        if isinstance(options, str):
            options = options.split(",")
        options = list(dict.fromkeys(str(o).strip() for o in options if str(o).strip()))
        fields.append({"key": key, "label": label, "options": options})
    return fields


def _clean_setting(key, value):
    if key == "system_prompt":
        return str(value or "").strip()[:5000]
    if key in ("ground_truth_min_words", "ground_truth_max_words"):
        try:
            n = int(value or 0)
        except (TypeError, ValueError):
            raise ValueError("Word counts must be whole numbers (0 = no limit).")
        if n < 0:
            raise ValueError("Word counts can't be negative.")
        return n
    if key == "profile_fields":
        return _clean_profile_fields(value)
    if key == "example_annotation_ids":
        if isinstance(value, str):
            value = value.split()
        return [str(v).strip() for v in (value or []) if str(v).strip()][:50]
    raise ValueError(f"Unknown setting '{key}'.")


def update_settings(data, username):
    unknown = set(data) - set(DEFAULT_SETTINGS)
    if unknown:
        raise ValueError(f"Unknown setting(s): {', '.join(sorted(unknown))}.")
    clean = {k: _clean_setting(k, v) for k, v in data.items()}
    merged = {**get_settings(), **clean}
    lo, hi = merged["ground_truth_min_words"], merged["ground_truth_max_words"]
    if lo and hi and lo > hi:
        raise ValueError("The minimum word count is larger than the maximum.")
    db.transaction([
        ("""
            INSERT INTO settings (key, value_json, updated_at, updated_by) VALUES (?, ?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json,
                updated_at = excluded.updated_at, updated_by = excluded.updated_by
         """, (k, json.dumps(v, ensure_ascii=False), now_iso(), username))
        for k, v in clean.items()
    ])
    _invalidate()
    return get_settings()


# ============================================================ peer-review groups

def list_peer_review_groups():
    def load():
        out = []
        for row in db.query("SELECT * FROM peer_review_groups ORDER BY region COLLATE NOCASE"):
            row["quotas"] = json.loads(row.pop("quotas_json") or "{}")
            out.append(row)
        return out
    return _cached("peer_review_groups", load)


def get_peer_review_group(region):
    return next((g for g in list_peer_review_groups() if g["region"].casefold() == str(region or "").casefold()), None)


def save_peer_review_group(region, data, known_usernames):
    if region not in [r["name"] for r in list_regions()]:
        raise LookupError("Region not found.")
    seed = _clean_text(data.get("seed") or f"{slugify(region)}-v1", "Seed", max_len=100)
    quotas = {}
    for username, quota in (data.get("quotas") or {}).items():
        if username not in known_usernames:
            raise ValueError(f"Unknown annotator '{username}'.")
        try:
            quota = int(quota)
        except (TypeError, ValueError):
            raise ValueError(f"The quota for {username} must be a whole number.")
        if quota < 0:
            raise ValueError("Quotas can't be negative.")
        quotas[username] = quota
    if len(quotas) == 1:
        raise ValueError("A peer-review group needs at least two annotators (or none).")
    db.transaction([
        ("""
            INSERT INTO peer_review_groups (region, seed, quotas_json, updated_at) VALUES (?, ?, ?, ?)
            ON CONFLICT(region) DO UPDATE SET seed = excluded.seed, quotas_json = excluded.quotas_json,
                updated_at = excluded.updated_at
         """, (region, seed, json.dumps(quotas, ensure_ascii=False), now_iso())),
        # Regenerate this region's assignments from the new group on next use.
        ("DELETE FROM peer_review_assignments WHERE region = ?", (region.casefold(),)),
    ])
    _invalidate()


_init()
