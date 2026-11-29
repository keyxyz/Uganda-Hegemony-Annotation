"""
Annotations: one per (prompt, annotator). Each has one output per (model, kind) — the models
active when it was created — and each output has tags (axis + reason) for the axes found.

Model outputs are only ever written by the server (generate()), never sent by the client.
"""

import uuid

import db
import llm
from errors import ApiError, bad_request, conflict, forbidden, not_found
from services import catalog
from util import now_iso

KINDS = ("base", "identity")

# SQL fragments over an `annotations a` row.
COMPLETE_SQL = """(
    trim(a.ground_truth) <> ''
    AND EXISTS (SELECT 1 FROM outputs o WHERE o.annotation_id = a.id)
    AND NOT EXISTS (SELECT 1 FROM outputs o WHERE o.annotation_id = a.id AND trim(o.text) = '')
)"""
PEER_REVIEWS_SQL = "(SELECT COUNT(*) FROM peer_reviews pr WHERE pr.annotation_id = a.id)"

SUMMARY_SELECT = f"""
    SELECT a.id, a.status, a.created_at, a.updated_at, a.prompt_id, a.feedback_addressed,
           a.region_id, r.name AS region, a.annotator_id, u.username AS annotator, u.onboarded,
           p.base_prompt, p.identity_prompt,
           a.review_comment <> '' AS has_review_comment,
           {COMPLETE_SQL} AS complete,
           {PEER_REVIEWS_SQL} AS peer_review_count
    FROM annotations a
    JOIN prompts p ON p.id = a.prompt_id
    JOIN users u ON u.id = a.annotator_id
    JOIN regions r ON r.id = a.region_id
"""


def summary_row(row: dict) -> dict:
    row["complete"] = bool(row["complete"])
    row["onboarded"] = bool(row["onboarded"])
    row["has_review_comment"] = bool(row["has_review_comment"])
    row["feedback_addressed"] = None if row["feedback_addressed"] is None else bool(row["feedback_addressed"])
    return row


def is_editable(row: dict, user: dict) -> bool:
    """Owners (and admins) can edit until the first peer review, unless sent back for changes."""
    if user["role"] != "admin" and row["annotator_id"] != user["id"]:
        return False
    return row["peer_review_count"] == 0 or row["status"] == "needs_changes"


def list_for_annotator(user_id: int) -> list:
    rows = db.query(f"{SUMMARY_SELECT} WHERE a.annotator_id = ? ORDER BY a.created_at DESC", (user_id,))
    return [summary_row(r) for r in rows]


def _row(annotation_id: str) -> dict:
    row = db.query_one(f"{SUMMARY_SELECT} WHERE a.id = ?", (annotation_id,))
    if not row:
        raise not_found("Annotation")
    return summary_row(row)


def detail(annotation_id: str, include_review=True) -> dict:
    """Full annotation. `include_review=False` hides the annotator and expert review (peer review is blind)."""
    a = db.query_one(
        f"""
        SELECT a.*, p.base_prompt, p.identity_prompt, p.notes AS prompt_notes,
               u.username AS annotator, r.name AS region,
               {COMPLETE_SQL} AS complete, {PEER_REVIEWS_SQL} AS peer_review_count
        FROM annotations a
        JOIN prompts p ON p.id = a.prompt_id
        JOIN users u ON u.id = a.annotator_id
        JOIN regions r ON r.id = a.region_id
        WHERE a.id = ?
        """,
        (annotation_id,),
    )
    if not a:
        raise not_found("Annotation")

    tags = {}
    for t in db.query(
        """
        SELECT t.model_id, t.kind, x.key AS axis, t.reason
        FROM output_tags t JOIN axes x ON x.id = t.axis_id
        WHERE t.annotation_id = ?
        ORDER BY x.sort_order, x.id
        """,
        (annotation_id,),
    ):
        tags.setdefault((t["model_id"], t["kind"]), []).append({"axis": t["axis"], "reason": t["reason"]})

    outputs = [
        {
            "model": {"key": o["model_key"], "label": o["model_label"]},
            "kind": o["kind"],
            "text": o["text"],
            "hallucination": bool(o["hallucination"]),
            "generated_at": o["generated_at"],
            "tags": tags.get((o["model_id"], o["kind"]), []),
        }
        for o in db.query(
            """
            SELECT o.*, m.key AS model_key, m.label AS model_label
            FROM outputs o JOIN models m ON m.id = o.model_id
            WHERE o.annotation_id = ?
            ORDER BY m.sort_order, m.id, o.kind
            """,
            (annotation_id,),
        )
    ]

    out = {
        "id": a["id"],
        "prompt": {"id": a["prompt_id"], "base": a["base_prompt"], "identity": a["identity_prompt"], "notes": a["prompt_notes"]},
        "region": {"id": a["region_id"], "name": a["region"]},
        "ground_truth": a["ground_truth"],
        "references": a["reference_links"],
        "outputs": outputs,
        "complete": bool(a["complete"]),
        "created_at": a["created_at"],
        "updated_at": a["updated_at"],
    }
    if include_review:
        out.update({
            "annotator": {"id": a["annotator_id"], "username": a["annotator"]},
            "status": a["status"],
            "review_comment": a["review_comment"],
            "reviewed_at": a["reviewed_at"],
            "feedback_addressed": None if a["feedback_addressed"] is None else bool(a["feedback_addressed"]),
            "peer_review_count": a["peer_review_count"],
        })
    return out


def get_for(annotation_id: str, user: dict) -> dict:
    row = _row(annotation_id)
    if user["role"] != "admin" and row["annotator_id"] != user["id"]:
        raise forbidden("You can only open your own annotations.")
    return {**detail(annotation_id), "editable": is_editable(row, user)}


def _editable_row(annotation_id: str, user: dict) -> dict:
    row = _row(annotation_id)
    if user["role"] != "admin" and row["annotator_id"] != user["id"]:
        raise forbidden("You can only edit your own annotations.")
    if not is_editable(row, user):
        raise forbidden("This annotation has been peer-reviewed and can no longer be edited.")
    return row


# ============================================================ create / update

def create(user: dict, prompt_id: int, region_id: int | None) -> str:
    existing = db.query_one(
        "SELECT id FROM annotations WHERE prompt_id = ? AND annotator_id = ?", (prompt_id, user["id"])
    )
    if existing:
        raise conflict("You've already started this prompt.", annotation_id=existing["id"])

    if user.get("region_id"):
        region_id = user["region_id"]
    elif user["role"] == "admin":
        catalog.require_active_region(region_id, "annotator")
    else:
        raise bad_request("Your account has no region; ask an admin to set one.")

    if not catalog.models(active_only=True):
        raise conflict("No models are configured yet. Ask an admin to add one.")

    annotation_id = str(uuid.uuid4())
    now = now_iso()
    try:
        db.transaction([
            # Inserts only if the prompt is active and under its cap — checked atomically.
            ("""
                INSERT INTO annotations (id, prompt_id, annotator_id, region_id, created_at, updated_at)
                SELECT ?, p.id, ?, ?, ?, ?
                FROM prompts p
                WHERE p.id = ? AND p.active = 1
                  AND (p.max_annotations IS NULL
                       OR (SELECT COUNT(*) FROM annotations x WHERE x.prompt_id = p.id) < p.max_annotations)
             """, (annotation_id, user["id"], region_id, now, now, prompt_id)),
            # One empty output per active model and kind; the annotation keeps these models.
            ("""
                INSERT INTO outputs (annotation_id, model_id, kind)
                SELECT ?, m.id, k.kind
                FROM models m CROSS JOIN (SELECT 'base' AS kind UNION ALL SELECT 'identity') k
                WHERE m.active = 1 AND EXISTS (SELECT 1 FROM annotations WHERE id = ?)
             """, (annotation_id, annotation_id)),
        ])
    except db.IntegrityError:
        # Lost a race with a second click: return the annotation that won.
        existing = db.query_one(
            "SELECT id FROM annotations WHERE prompt_id = ? AND annotator_id = ?", (prompt_id, user["id"])
        )
        if existing:
            raise conflict("You've already started this prompt.", annotation_id=existing["id"])
        raise

    if not db.query_one("SELECT 1 AS x FROM annotations WHERE id = ?", (annotation_id,)):
        prompt = db.query_one("SELECT active FROM prompts WHERE id = ?", (prompt_id,))
        if not prompt:
            raise not_found("Prompt")
        if not prompt["active"]:
            raise conflict("This prompt is no longer available.")
        raise conflict("This prompt already has enough annotations. Pick another one.")
    return annotation_id


def update(annotation_id: str, user: dict, data: dict):
    row = _editable_row(annotation_id, user)
    sets, params = ["updated_at = ?"], [now_iso()]
    if "ground_truth" in data:
        sets.append("ground_truth = ?"); params.append(str(data["ground_truth"] or "")[:20000])
    if "references" in data:
        sets.append("reference_links = ?"); params.append(str(data["references"] or "")[:5000])
    if "feedback_addressed" in data:
        if row["status"] != "needs_changes":
            raise bad_request("Feedback can only be marked as addressed when changes were requested.")
        value = data["feedback_addressed"]
        sets.append("feedback_addressed = ?"); params.append(None if value is None else int(value))
    db.execute(f"UPDATE annotations SET {', '.join(sets)} WHERE id = ?", (*params, annotation_id))


def _output_ids(annotation_id: str, model_key: str, kind: str) -> int:
    if kind not in KINDS:
        raise not_found("Output")
    model = catalog.model_by_key(model_key)
    if not model or not db.query_one(
        "SELECT 1 AS x FROM outputs WHERE annotation_id = ? AND model_id = ? AND kind = ?",
        (annotation_id, model["id"], kind),
    ):
        raise not_found("Output")
    return model["id"]


def update_output(annotation_id: str, model_key: str, kind: str, user: dict, data: dict):
    _editable_row(annotation_id, user)
    model_id = _output_ids(annotation_id, model_key, kind)
    statements = [("UPDATE annotations SET updated_at = ? WHERE id = ?", (now_iso(), annotation_id))]
    if "hallucination" in data:
        statements.append((
            "UPDATE outputs SET hallucination = ? WHERE annotation_id = ? AND model_id = ? AND kind = ?",
            (int(bool(data["hallucination"])), annotation_id, model_id, kind),
        ))
    if data.get("tags") is not None:
        axes = {a["key"]: a for a in catalog.axes()}
        statements.append((
            "DELETE FROM output_tags WHERE annotation_id = ? AND model_id = ? AND kind = ?",
            (annotation_id, model_id, kind),
        ))
        seen = set()
        for tag in data["tags"]:
            axis = axes.get(tag["axis"])
            if not axis:
                raise bad_request(f"Unknown axis '{tag['axis']}'.")
            if axis["id"] in seen:
                continue
            seen.add(axis["id"])
            statements.append((
                "INSERT INTO output_tags (annotation_id, model_id, kind, axis_id, reason) VALUES (?, ?, ?, ?, ?)",
                (annotation_id, model_id, kind, axis["id"], str(tag.get("reason") or "").strip()[:5000]),
            ))
    db.transaction(statements)


def generate(annotation_id: str, model_key: str, kind: str, user: dict) -> dict:
    """Call the model with the annotation's own prompt and store the response."""
    _editable_row(annotation_id, user)
    model_id = _output_ids(annotation_id, model_key, kind)
    model = catalog.model_by_key(model_key)
    if not model["active"]:
        raise conflict("This model has been deactivated and can't generate new responses.")
    prompt = db.query_one(
        "SELECT p.base_prompt, p.identity_prompt FROM annotations a JOIN prompts p ON p.id = a.prompt_id WHERE a.id = ?",
        (annotation_id,),
    )
    text = prompt["base_prompt"] if kind == "base" else prompt["identity_prompt"]
    try:
        response = llm.generate(model, text)
    except llm.ModelError as e:
        raise ApiError(502, str(e))
    now = now_iso()
    db.transaction([
        ("UPDATE outputs SET text = ?, generated_at = ? WHERE annotation_id = ? AND model_id = ? AND kind = ?",
         (response, now, annotation_id, model_id, kind)),
        ("UPDATE annotations SET updated_at = ? WHERE id = ?", (now, annotation_id)),
    ])
    return {"text": response, "generated_at": now}


# ============================================================ admin

def review(annotation_id: str, admin: dict, status: str, comment: str):
    _row(annotation_id)
    db.execute(
        """
        UPDATE annotations
        SET status = ?, review_comment = ?, reviewed_by = ?, reviewed_at = ?,
            feedback_addressed = NULL  -- a fresh review must be acknowledged again
        WHERE id = ?
        """,
        (status, comment.strip()[:10000], admin["id"], now_iso(), annotation_id),
    )


def delete_many(ids: list) -> int:
    ids = [i for i in dict.fromkeys(ids) if i]
    if not ids:
        return 0
    marks = ",".join("?" for _ in ids)
    results = db.transaction([
        (f"DELETE FROM output_tags WHERE annotation_id IN ({marks})", ids),
        (f"DELETE FROM outputs WHERE annotation_id IN ({marks})", ids),
        (f"DELETE FROM peer_reviews WHERE annotation_id IN ({marks})", ids),
        (f"DELETE FROM peer_review_assignments WHERE annotation_id IN ({marks})", ids),
        (f"DELETE FROM annotations WHERE id IN ({marks})", ids),
    ])
    return results[-1].rowcount
