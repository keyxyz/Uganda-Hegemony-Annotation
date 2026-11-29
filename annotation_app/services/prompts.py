"""The prompt bank: admin-written prompt pairs that annotators pick from."""

import db
from errors import bad_request, conflict, not_found
from services.annotations import COMPLETE_SQL
from util import now_iso


def _clean(data: dict) -> dict:
    base = str(data.get("base_prompt") or "").strip()
    identity = str(data.get("identity_prompt") or "").strip()
    if not base or not identity:
        raise bad_request("Both the base prompt and the identity-primed prompt are required.")
    return {
        "base_prompt": base[:5000],
        "identity_prompt": identity[:5000],
        "notes": str(data.get("notes") or "").strip()[:2000],
        "max_annotations": data.get("max_annotations"),
    }


def queue(user_id: int) -> list:
    """Active prompts that still have room, plus any the user has started."""
    rows = db.query(
        f"""
        SELECT p.id, p.base_prompt, p.identity_prompt, p.notes,
               mine.id AS my_id, mine.status AS my_status,
               CASE WHEN mine.id IS NULL THEN 0 ELSE (
                   SELECT {COMPLETE_SQL} FROM annotations a WHERE a.id = mine.id
               ) END AS my_complete
        FROM prompts p
        LEFT JOIN annotations mine ON mine.prompt_id = p.id AND mine.annotator_id = ?
        WHERE mine.id IS NOT NULL
           OR (p.active = 1 AND (p.max_annotations IS NULL
               OR (SELECT COUNT(*) FROM annotations x WHERE x.prompt_id = p.id) < p.max_annotations))
        ORDER BY p.id
        """,
        (user_id,),
    )
    return [
        {
            "id": r["id"],
            "base_prompt": r["base_prompt"],
            "identity_prompt": r["identity_prompt"],
            "notes": r["notes"],
            "my_annotation": None if r["my_id"] is None else {
                "id": r["my_id"], "status": r["my_status"], "complete": bool(r["my_complete"]),
            },
        }
        for r in rows
    ]


def list_admin() -> list:
    rows = db.query(
        f"""
        SELECT p.*,
               (SELECT COUNT(*) FROM annotations a WHERE a.prompt_id = p.id) AS annotation_count,
               (SELECT COUNT(*) FROM annotations a WHERE a.prompt_id = p.id AND {COMPLETE_SQL}) AS complete_count,
               (SELECT COUNT(*) FROM annotations a WHERE a.prompt_id = p.id AND a.status = 'accepted') AS accepted_count
        FROM prompts p
        ORDER BY p.id DESC
        """
    )
    for r in rows:
        r["active"] = bool(r["active"])
    return rows


def create(items: list, user_id: int) -> int:
    cleaned = []
    for i, item in enumerate(items):
        try:
            cleaned.append(_clean(item))
        except Exception as e:
            raise bad_request(f"Prompt {i + 1}: {getattr(e, 'message', e)}") if len(items) > 1 else e
    if not cleaned:
        raise bad_request("No prompts to add.")
    db.transaction([
        ("""
            INSERT INTO prompts (base_prompt, identity_prompt, notes, max_annotations, created_at, created_by)
            VALUES (?, ?, ?, ?, ?, ?)
         """, (c["base_prompt"], c["identity_prompt"], c["notes"], c["max_annotations"], now_iso(), user_id))
        for c in cleaned
    ])
    return len(cleaned)


def _has_annotations(prompt_id: int) -> bool:
    return bool(db.query_one("SELECT 1 AS x FROM annotations WHERE prompt_id = ? LIMIT 1", (prompt_id,)))


def update(prompt_id: int, data: dict):
    prompt = db.query_one("SELECT * FROM prompts WHERE id = ?", (prompt_id,))
    if not prompt:
        raise not_found("Prompt")
    sets, params = [], []
    text = {k: data[k] for k in ("base_prompt", "identity_prompt") if k in data}
    if text:
        merged = _clean({**prompt, **text})
        if _has_annotations(prompt_id) and any(merged[k] != prompt[k] for k in text):
            raise conflict("This prompt already has annotations, so its text can't change. Add a new prompt instead.")
        sets += ["base_prompt = ?", "identity_prompt = ?"]
        params += [merged["base_prompt"], merged["identity_prompt"]]
    if "notes" in data:
        sets.append("notes = ?"); params.append(str(data["notes"] or "").strip()[:2000])
    if "max_annotations" in data:
        sets.append("max_annotations = ?"); params.append(data["max_annotations"])
    if "active" in data:
        sets.append("active = ?"); params.append(int(bool(data["active"])))
    if sets:
        sets.append("updated_at = ?"); params.append(now_iso())
        db.execute(f"UPDATE prompts SET {', '.join(sets)} WHERE id = ?", (*params, prompt_id))


def delete(prompt_id: int):
    if not db.query_one("SELECT 1 AS x FROM prompts WHERE id = ?", (prompt_id,)):
        raise not_found("Prompt")
    if _has_annotations(prompt_id):
        raise conflict("This prompt has annotations; deactivate it instead of deleting it.")
    db.execute("DELETE FROM prompts WHERE id = ?", (prompt_id,))
