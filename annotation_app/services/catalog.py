"""
Study configuration edited by admins: regions, models, axes, mechanisms and settings.
Reads are cached briefly in-process (the config endpoint is hit on every page load);
every write clears the cache.
"""

import re
import threading
import time

import db
from errors import bad_request, conflict, not_found
from util import dumps, loads, now_iso, slugify

KEY_RE = re.compile(r"^[a-z0-9][a-z0-9_]{1,39}$")
CACHE_SECONDS = 15

DEFAULT_SETTINGS = {
    "system_prompt": "",
    "ground_truth_min_words": 0,   # 0 = no limit
    "ground_truth_max_words": 0,
    "profile_fields": [],          # [{"key", "label", "options": [...]}]; empty options = free text
    "example_annotation_ids": [],  # pinned on the Examples page; empty = latest complete
}

_cache: dict = {}
_lock = threading.Lock()


def _cached(name, loader):
    now = time.monotonic()
    with _lock:
        hit = _cache.get(name)
        if hit and now - hit[0] < CACHE_SECONDS:
            return hit[1]
    value = loader()
    with _lock:
        _cache[name] = (now, value)
    return value


def invalidate():
    with _lock:
        _cache.clear()


def _text(value, label, required=True, max_len=2000) -> str:
    text = str(value or "").strip()
    if required and not text:
        raise bad_request(f"{label} is required.")
    return text[:max_len]


def _key(value, label) -> str:
    key = str(value or "").strip().lower()
    if not KEY_RE.match(key):
        raise bad_request(f"{label} must be 2–40 characters: lowercase letters, digits and '_'.")
    return key


def _next_order(table) -> int:
    return db.query_one(f"SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM {table}")["n"]


def _bools(row, *fields):
    for f in fields:
        row[f] = bool(row[f])
    return row


# ============================================================ regions

def regions(active_only=False) -> list:
    rows = _cached("regions", lambda: [
        _bools(r, "active") for r in db.query("SELECT * FROM regions ORDER BY sort_order, name COLLATE NOCASE")
    ])
    return [r for r in rows if r["active"]] if active_only else rows


def region(region_id):
    return next((r for r in regions() if r["id"] == region_id), None)


def create_region(name):
    name = _text(name, "Region name", max_len=80)
    try:
        db.execute("INSERT INTO regions (name, sort_order, created_at) VALUES (?, ?, ?)",
                   (name, _next_order("regions"), now_iso()))
    except db.IntegrityError:
        raise conflict("A region with that name already exists.")
    invalidate()


def update_region(region_id, data: dict):
    if not region(region_id):
        raise not_found("Region")
    sets, params = [], []
    if "name" in data:
        sets.append("name = ?"); params.append(_text(data["name"], "Region name", max_len=80))
    if "active" in data:
        sets.append("active = ?"); params.append(int(bool(data["active"])))
    if "sort_order" in data:
        sets.append("sort_order = ?"); params.append(int(data["sort_order"]))
    if sets:
        try:
            db.execute(f"UPDATE regions SET {', '.join(sets)} WHERE id = ?", (*params, region_id))
        except db.IntegrityError:
            raise conflict("A region with that name already exists.")
        invalidate()


def region_usage(region_id) -> dict:
    row = db.query_one(
        """
        SELECT (SELECT COUNT(*) FROM users WHERE region_id = ?) AS users,
               (SELECT COUNT(*) FROM annotations WHERE region_id = ?) AS annotations
        """,
        (region_id, region_id),
    )
    return {"users": row["users"], "annotations": row["annotations"]}


def delete_region(region_id):
    if not region(region_id):
        raise not_found("Region")
    usage = region_usage(region_id)
    if usage["users"] or usage["annotations"]:
        raise conflict("This region has users or annotations; deactivate it instead of deleting it.")
    db.transaction([
        ("DELETE FROM peer_review_members WHERE region_id = ?", (region_id,)),
        ("DELETE FROM regions WHERE id = ?", (region_id,)),
    ])
    invalidate()


def require_active_region(region_id, role) -> int | None:
    """Validate a user's region: annotators need an active region; admins may have none."""
    if region_id is None:
        if role == "annotator":
            if not regions(active_only=True):
                raise bad_request("Add a region under Configuration › Regions before creating annotators.")
            raise bad_request("Annotators need a region.")
        return None
    r = region(region_id)
    if not r or not r["active"]:
        raise bad_request("Choose an active region.")
    return region_id


# ============================================================ models

def _model_row(r):
    _bools(r, "active")
    r["params"] = loads(r["params"], {})
    return r


def models(active_only=False) -> list:
    rows = _cached("models", lambda: [
        _model_row(r) for r in db.query("SELECT * FROM models ORDER BY sort_order, label COLLATE NOCASE")
    ])
    return [m for m in rows if m["active"]] if active_only else rows


def model_by_key(key):
    return next((m for m in models() if m["key"] == key), None)


def _params(value) -> dict:
    if {"model", "messages"} & set(value or {}):
        raise bad_request("Extra request parameters can't override 'model' or 'messages'.")
    return value or {}


def create_model(data: dict):
    label = _text(data.get("label"), "Label", max_len=80)
    key = _key(data.get("key") or slugify(label), "Model key")
    try:
        db.execute(
            "INSERT INTO models (key, label, provider_model, params, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (key, label, _text(data.get("provider_model"), "Provider model id", max_len=200),
             dumps(_params(data.get("params"))), _next_order("models"), now_iso()),
        )
    except db.IntegrityError:
        raise conflict(f"A model with key '{key}' already exists.")
    invalidate()


def update_model(key, data: dict):
    model = model_by_key(key)
    if not model:
        raise not_found("Model")
    sets, params = [], []
    if "label" in data:
        sets.append("label = ?"); params.append(_text(data["label"], "Label", max_len=80))
    if "provider_model" in data:
        sets.append("provider_model = ?"); params.append(_text(data["provider_model"], "Provider model id", max_len=200))
    if "params" in data:
        sets.append("params = ?"); params.append(dumps(_params(data["params"])))
    if "active" in data:
        sets.append("active = ?"); params.append(int(bool(data["active"])))
    if "sort_order" in data:
        sets.append("sort_order = ?"); params.append(int(data["sort_order"]))
    if sets:
        db.execute(f"UPDATE models SET {', '.join(sets)} WHERE id = ?", (*params, model["id"]))
        invalidate()


def model_used(model_id) -> bool:
    return bool(db.query_one("SELECT 1 AS x FROM outputs WHERE model_id = ? LIMIT 1", (model_id,)))


def delete_model(key):
    model = model_by_key(key)
    if not model:
        raise not_found("Model")
    if model_used(model["id"]):
        raise conflict("Annotations include this model's outputs; deactivate it instead of deleting it.")
    db.execute("DELETE FROM models WHERE id = ?", (model["id"],))
    invalidate()


# ============================================================ axes & mechanisms

def _axis_row(r):
    _bools(r, "active")
    r["look_for"] = loads(r["look_for"], [])
    return r


def axes(active_only=False) -> list:
    rows = _cached("axes", lambda: [
        _axis_row(r) for r in db.query("SELECT * FROM axes ORDER BY sort_order, label COLLATE NOCASE")
    ])
    return [a for a in rows if a["active"]] if active_only else rows


def axis_by_key(key):
    return next((a for a in axes() if a["key"] == key), None)


def _axis_values(data: dict) -> dict:
    look_for = [str(v).strip()[:500] for v in data.get("look_for") or [] if str(v).strip()][:30]
    return {
        "label": _text(data.get("label"), "Label", max_len=200),
        "description": _text(data.get("description"), "Description", required=False, max_len=5000),
        "look_for": dumps(look_for),
        "example": _text(data.get("example"), "Example", required=False, max_len=3000),
    }


def create_axis(data: dict):
    v = _axis_values(data)
    key = _key(data.get("key") or slugify(v["label"]), "Axis key")
    try:
        db.execute(
            "INSERT INTO axes (key, label, description, look_for, example, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (key, v["label"], v["description"], v["look_for"], v["example"], _next_order("axes"), now_iso()),
        )
    except db.IntegrityError:
        raise conflict(f"An axis with key '{key}' already exists.")
    invalidate()


def update_axis(key, data: dict):
    axis = axis_by_key(key)
    if not axis:
        raise not_found("Axis")
    sets, params = [], []
    if {"label", "description", "look_for", "example"} & set(data):
        v = _axis_values({**axis, **data})
        sets += ["label = ?", "description = ?", "look_for = ?", "example = ?"]
        params += [v["label"], v["description"], v["look_for"], v["example"]]
    if "active" in data:
        sets.append("active = ?"); params.append(int(bool(data["active"])))
    if "sort_order" in data:
        sets.append("sort_order = ?"); params.append(int(data["sort_order"]))
    if sets:
        db.execute(f"UPDATE axes SET {', '.join(sets)} WHERE id = ?", (*params, axis["id"]))
        invalidate()


def tagged_axis_ids() -> set:
    return {r["axis_id"] for r in db.query("SELECT DISTINCT axis_id FROM output_tags")}


def delete_axis(key):
    axis = axis_by_key(key)
    if not axis:
        raise not_found("Axis")
    if axis["id"] in tagged_axis_ids():
        raise conflict("Annotations have tagged this axis; deactivate it instead of deleting it.")
    db.execute("DELETE FROM axes WHERE id = ?", (axis["id"],))
    invalidate()


def mechanisms() -> list:
    return _cached("mechanisms", lambda: db.query("SELECT * FROM mechanisms ORDER BY sort_order, id"))


def replace_mechanisms(items: list):
    rows = [
        (_text(m.get("name"), f"Mechanism {i + 1} name", max_len=200),
         _text(m.get("description"), "Description", required=False, max_len=2000))
        for i, m in enumerate(items)
    ]
    db.transaction([
        ("DELETE FROM mechanisms", ()),
        *[("INSERT INTO mechanisms (name, description, sort_order) VALUES (?, ?, ?)", (n, d, i))
          for i, (n, d) in enumerate(rows)],
    ])
    invalidate()


def import_framework(axes_in: list, mechanisms_in):
    """Add or update axes by key (one transaction), then replace mechanisms if given."""
    existing = {a["key"] for a in axes()}
    order = _next_order("axes")
    statements = []
    for i, item in enumerate(axes_in):
        try:
            v = _axis_values(item)
            key = _key(item.get("key") or slugify(v["label"]), "Axis key")
        except Exception as e:
            raise bad_request(f"Axis {i + 1}: {getattr(e, 'message', e)}")
        if key in existing:
            statements.append((
                "UPDATE axes SET label = ?, description = ?, look_for = ?, example = ? WHERE key = ?",
                (v["label"], v["description"], v["look_for"], v["example"], key),
            ))
        else:
            statements.append((
                "INSERT INTO axes (key, label, description, look_for, example, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (key, v["label"], v["description"], v["look_for"], v["example"], order, now_iso()),
            ))
            existing.add(key)
            order += 1
    if statements:
        db.transaction(statements)
    if mechanisms_in is not None:
        replace_mechanisms(mechanisms_in)
    invalidate()
    return {"axes": len(axes_in), "mechanisms": len(mechanisms_in or [])}


# ============================================================ settings

def settings() -> dict:
    def load():
        values = dict(DEFAULT_SETTINGS)
        for row in db.query("SELECT key, value FROM settings"):
            if row["key"] in values:
                values[row["key"]] = loads(row["value"], DEFAULT_SETTINGS[row["key"]])
        return values
    return dict(_cached("settings", load))


def _profile_fields(fields: list) -> list:
    out, seen = [], set()
    for i, f in enumerate(fields):
        label = _text(f.get("label"), f"Question {i + 1}", max_len=200)
        key = _key(f.get("key") or slugify(label), f"Question {i + 1} key")
        if key in seen:
            raise bad_request(f"Two profile questions share the key '{key}'.")
        seen.add(key)
        options = list(dict.fromkeys(str(o).strip() for o in f.get("options") or [] if str(o).strip()))
        out.append({"key": key, "label": label, "options": options})
    return out


def update_settings(data: dict, user_id: int) -> dict:
    clean = {}
    for key, value in data.items():
        if key == "system_prompt":
            clean[key] = str(value or "").strip()[:5000]
        elif key in ("ground_truth_min_words", "ground_truth_max_words"):
            clean[key] = int(value or 0)
        elif key == "profile_fields":
            clean[key] = _profile_fields(value or [])
        elif key == "example_annotation_ids":
            clean[key] = [str(v).strip() for v in value or [] if str(v).strip()][:50]
    merged = {**settings(), **clean}
    lo, hi = merged["ground_truth_min_words"], merged["ground_truth_max_words"]
    if lo and hi and lo > hi:
        raise bad_request("The minimum word count is larger than the maximum.")
    db.transaction([
        ("""
            INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at,
                updated_by = excluded.updated_by
         """, (k, dumps(v), now_iso(), user_id))
        for k, v in clean.items()
    ])
    invalidate()
    return settings()
