"""
The prompt bank. Admins write prompt pairs (base + identity-primed); annotators pick
one and annotate it. Each annotator can annotate a prompt once; `max_annotations`
optionally caps the total across annotators.
"""

import db
from storage import now_iso


def _init():
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS prompts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            base_prompt TEXT NOT NULL,
            identity_prompt TEXT NOT NULL,
            notes TEXT NOT NULL DEFAULT '',
            active INTEGER NOT NULL DEFAULT 1,
            max_annotations INTEGER,
            created_at TEXT NOT NULL,
            created_by TEXT,
            updated_at TEXT
        )
        """
    )


def _row(row) -> dict:
    if not row:
        return None
    d = dict(row)
    d["active"] = bool(d["active"])
    return d


def _clean(data: dict) -> dict:
    base = str(data.get("base_prompt") or "").strip()
    identity = str(data.get("identity_prompt") or "").strip()
    if not base or not identity:
        raise ValueError("Both the base prompt and the identity-primed prompt are required.")
    cap = data.get("max_annotations")
    if cap in ("", None):
        cap = None
    else:
        try:
            cap = int(cap)
        except (TypeError, ValueError):
            raise ValueError("The annotation cap must be a whole number.")
        if cap < 1:
            raise ValueError("The annotation cap must be at least 1 (or empty for no cap).")
    return {
        "base_prompt": base,
        "identity_prompt": identity,
        "notes": str(data.get("notes") or "").strip(),
        "max_annotations": cap,
    }


def list_prompts() -> list:
    return [_row(r) for r in db.query("SELECT * FROM prompts ORDER BY id")]


def get_prompt(prompt_id):
    try:
        prompt_id = int(prompt_id)
    except (TypeError, ValueError):
        return None
    return _row(db.query_one("SELECT * FROM prompts WHERE id = ?", (prompt_id,)))


def create_prompts(items: list, created_by: str) -> list:
    """Create one or more prompts in a single transaction (all or nothing)."""
    cleaned = []
    for i, item in enumerate(items or []):
        try:
            cleaned.append(_clean(item or {}))
        except ValueError as e:
            raise ValueError(f"Prompt {i + 1}: {e}") if len(items) > 1 else e
    if not cleaned:
        raise ValueError("No prompts to add.")
    results = db.transaction([
        (
            """
            INSERT INTO prompts (base_prompt, identity_prompt, notes, max_annotations, created_at, created_by)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (c["base_prompt"], c["identity_prompt"], c["notes"], c["max_annotations"], now_iso(), created_by),
        )
        for c in cleaned
    ])
    ids = [r.lastrowid for r in results]
    rows = db.query(f"SELECT * FROM prompts WHERE id IN ({','.join('?' for _ in ids)}) ORDER BY id", ids)
    return [_row(r) for r in rows]


def update_prompt(prompt_id, data: dict, *, has_annotations: bool) -> dict:
    prompt = get_prompt(prompt_id)
    if not prompt:
        raise LookupError("Prompt not found.")
    sets, params = [], []
    text_fields = {"base_prompt", "identity_prompt"} & set(data)
    if text_fields:
        if has_annotations and any(str(data[f] or "").strip() != prompt[f] for f in text_fields):
            raise ValueError("This prompt already has annotations, so its text can't change. Add a new prompt instead.")
        merged = _clean({**prompt, **data})
        sets += ["base_prompt = ?", "identity_prompt = ?"]
        params += [merged["base_prompt"], merged["identity_prompt"]]
    if "notes" in data:
        sets.append("notes = ?"); params.append(str(data.get("notes") or "").strip())
    if "max_annotations" in data:
        sets.append("max_annotations = ?"); params.append(_clean({**prompt, "max_annotations": data["max_annotations"]})["max_annotations"])
    if "active" in data:
        sets.append("active = ?"); params.append(int(bool(data["active"])))
    if sets:
        sets.append("updated_at = ?"); params.append(now_iso())
        db.execute(f"UPDATE prompts SET {', '.join(sets)} WHERE id = ?", (*params, prompt["id"]))
    return get_prompt(prompt["id"])


def delete_prompt(prompt_id) -> bool:
    return db.execute("DELETE FROM prompts WHERE id = ?", (int(prompt_id),)).rowcount > 0


_init()
