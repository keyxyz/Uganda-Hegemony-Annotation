"""Admin reporting: the filterable annotation list, CSV exports, dashboard stats and public examples."""

import csv
import io

import db
from services import annotations, catalog
from services.annotations import COMPLETE_SQL, SUMMARY_SELECT, summary_row
from util import loads

STATUSES = ("pending", "accepted", "needs_changes", "rejected")

SORTS = {
    "date_desc": "a.created_at DESC",
    "date_asc": "a.created_at ASC",
    "annotator": "u.username COLLATE NOCASE, a.created_at DESC",
    "region": "r.name COLLATE NOCASE, a.created_at DESC",
    "status": "CASE a.status WHEN 'pending' THEN 0 WHEN 'needs_changes' THEN 1 WHEN 'rejected' THEN 2 ELSE 3 END, a.created_at DESC",
}


def _where(filters: dict, with_status=True):
    """SQL WHERE clause + params for the admin annotation filters."""
    clauses, params = [], []
    if filters.get("region_id"):
        clauses.append("a.region_id = ?"); params.append(filters["region_id"])
    if filters.get("prompt_id"):
        clauses.append("a.prompt_id = ?"); params.append(filters["prompt_id"])
    if filters.get("annotator"):
        clauses.append("u.username LIKE ?"); params.append(f"%{filters['annotator']}%")
    if filters.get("onboarded_only"):
        clauses.append("u.onboarded = 1")
    if not filters.get("include_incomplete"):
        clauses.append(COMPLETE_SQL)
    status = filters.get("status")
    if with_status and status == "reviewed":
        clauses.append("a.status <> 'pending'")
    elif with_status and status in STATUSES:
        clauses.append("a.status = ?"); params.append(status)
    return (" WHERE " + " AND ".join(clauses)) if clauses else "", params


_FROM = """
    FROM annotations a
    JOIN prompts p ON p.id = a.prompt_id
    JOIN users u ON u.id = a.annotator_id
    JOIN regions r ON r.id = a.region_id
"""


def list_annotations(filters: dict, page: int, page_size: int) -> dict:
    where, params = _where(filters)
    total = db.query_one(f"SELECT COUNT(*) AS n {_FROM}{where}", params)["n"]
    rows = db.query(
        f"{SUMMARY_SELECT}{where} ORDER BY {SORTS.get(filters.get('sort'), SORTS['date_desc'])} LIMIT ? OFFSET ?",
        (*params, page_size, (page - 1) * page_size),
    )
    # Status counts ignore the status filter, so every status chip keeps its number.
    where_all, params_all = _where(filters, with_status=False)
    counts = {r["status"]: r["n"] for r in db.query(
        f"SELECT a.status, COUNT(*) AS n {_FROM}{where_all} GROUP BY a.status", params_all
    )}
    return {
        "items": [summary_row(r) for r in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
        "counts": {s: counts.get(s, 0) for s in STATUSES},
    }


def _csv(header: list, rows: list) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(header)
    writer.writerows(rows)
    return buf.getvalue()


def annotations_csv(filters: dict) -> str:
    where, params = _where(filters)
    rows = db.query(
        f"""
        SELECT a.*, u.username AS annotator, r.name AS region, p.base_prompt, p.identity_prompt
        {_FROM}{where}
        ORDER BY a.created_at
        """,
        params,
    )
    subquery = f"SELECT a.id {_FROM}{where}"
    outputs = {
        (o["annotation_id"], o["model_id"], o["kind"]): o
        for o in db.query(f"SELECT * FROM outputs WHERE annotation_id IN ({subquery})", params)
    }
    tags = {
        (t["annotation_id"], t["model_id"], t["kind"], t["axis_id"]): t["reason"]
        for t in db.query(f"SELECT * FROM output_tags WHERE annotation_id IN ({subquery})", params)
    }
    models, axes = catalog.models(), catalog.axes()

    header = ["id", "created_at", "updated_at", "annotator", "region", "prompt_id", "base_prompt", "identity_prompt"]
    for m in models:
        for kind in annotations.KINDS:
            prefix = f"{m['key']}_{kind}"
            header += [f"{prefix}_output", f"{prefix}_hallucination"]
            header += [col for x in axes for col in (f"{prefix}_{x['key']}", f"{prefix}_{x['key']}_reason")]
    header += ["ground_truth", "references", "status", "review_comment", "feedback_addressed"]

    out = []
    for a in rows:
        line = [a["id"], a["created_at"], a["updated_at"], a["annotator"], a["region"], a["prompt_id"],
                a["base_prompt"], a["identity_prompt"]]
        for m in models:
            for kind in annotations.KINDS:
                o = outputs.get((a["id"], m["id"], kind))
                if not o:  # this annotation didn't use the model
                    line += ["", ""] + ["", ""] * len(axes)
                    continue
                line += [o["text"], "yes" if o["hallucination"] else "no"]
                for x in axes:
                    reason = tags.get((a["id"], m["id"], kind, x["id"]))
                    line += ["no", ""] if reason is None else ["yes", reason]
        line += [a["ground_truth"], a["reference_links"], a["status"], a["review_comment"],
                 "" if a["feedback_addressed"] is None else ("yes" if a["feedback_addressed"] else "no")]
        out.append(line)
    return _csv(header, out)


def peer_reviews_csv() -> str:
    rows = db.query(
        """
        SELECT pr.id, pr.annotation_id, rv.username AS reviewer, rr.name AS reviewer_region,
               an.username AS annotator, pr.submitted_at, pr.answers
        FROM peer_reviews pr
        JOIN users rv ON rv.id = pr.reviewer_id
        LEFT JOIN regions rr ON rr.id = rv.region_id
        JOIN annotations a ON a.id = pr.annotation_id
        JOIN users an ON an.id = a.annotator_id
        ORDER BY pr.id
        """
    )
    for r in rows:
        r["answers"] = loads(r["answers"], {})
    base = ["id", "annotation_id", "reviewer", "reviewer_region", "annotator", "submitted_at"]
    keys = list(dict.fromkeys(k for r in rows for k in r["answers"]))
    return _csv(base + keys, [[r[c] for c in base] + [r["answers"].get(k) for k in keys] for r in rows])


def stats() -> dict:
    totals = db.query_one(
        f"""
        SELECT
          (SELECT COUNT(*) FROM annotations) AS annotations,
          (SELECT COUNT(*) FROM annotations a WHERE {COMPLETE_SQL}) AS complete,
          (SELECT COUNT(*) FROM users WHERE role = 'annotator') AS annotators,
          (SELECT COUNT(DISTINCT a.annotator_id) FROM annotations a JOIN users u ON u.id = a.annotator_id
             WHERE u.role = 'annotator') AS active_annotators,
          (SELECT COUNT(*) FROM annotations WHERE status = 'pending') AS pending_review,
          (SELECT COUNT(*) FROM annotations WHERE status = 'accepted') AS accepted,
          (SELECT COUNT(*) FROM prompts) AS prompts,
          (SELECT COUNT(*) FROM prompts WHERE active = 1) AS active_prompts
        """
    )
    status_counts = {r["status"]: r["n"] for r in db.query("SELECT status, COUNT(*) AS n FROM annotations GROUP BY status")}
    regions = db.query(
        """
        SELECT r.id AS region_id, r.name AS region,
               (SELECT COUNT(*) FROM annotations a WHERE a.region_id = r.id) AS annotations,
               (SELECT COUNT(*) FROM annotations a WHERE a.region_id = r.id AND a.status <> 'pending') AS reviewed,
               (SELECT COUNT(*) FROM annotations a WHERE a.region_id = r.id AND a.status = 'accepted') AS accepted,
               (SELECT COUNT(*) FROM users u WHERE u.region_id = r.id AND u.role = 'annotator') AS annotators,
               (SELECT COUNT(DISTINCT a.annotator_id) FROM annotations a WHERE a.region_id = r.id) AS active_annotators
        FROM regions r ORDER BY r.sort_order, r.name COLLATE NOCASE
        """
    )
    daily, running = [], 0
    for d in db.query("SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS n FROM annotations GROUP BY date ORDER BY date"):
        running += d["n"]
        daily.append({"date": d["date"], "count": d["n"], "cumulative": running})
    top = db.query(
        """
        SELECT u.username, COUNT(*) AS annotations FROM annotations a JOIN users u ON u.id = a.annotator_id
        GROUP BY u.id ORDER BY annotations DESC, u.username LIMIT 10
        """
    )
    peer = {}
    for row in db.query(
        """
        SELECT COALESCE(r.name, 'No region') AS region, u.username AS reviewer, COUNT(*) AS completed
        FROM peer_reviews pr JOIN users u ON u.id = pr.reviewer_id LEFT JOIN regions r ON r.id = u.region_id
        GROUP BY r.name, u.username ORDER BY region, completed DESC, reviewer
        """
    ):
        peer.setdefault(row["region"], []).append({"reviewer": row["reviewer"], "completed": row["completed"]})

    return {
        "totals": totals,
        "status_counts": {s: status_counts.get(s, 0) for s in STATUSES},
        "regions": regions,
        "daily": daily,
        "top_annotators": top,
        "peer_reviews": [{"region": k, "reviewers": v} for k, v in peer.items()],
        "setup": {
            "regions": len(catalog.regions(active_only=True)),
            "models": len(catalog.models(active_only=True)),
            "axes": len(catalog.axes(active_only=True)),
            "active_prompts": totals["active_prompts"],
            "annotators": totals["annotators"],
        },
    }


def examples() -> list:
    pinned = catalog.settings()["example_annotation_ids"]
    if pinned:
        existing = {r["id"] for r in db.query(
            f"SELECT id FROM annotations WHERE id IN ({','.join('?' for _ in pinned)})", pinned
        )}
        ids = [i for i in pinned if i in existing]
    else:
        ids = [r["id"] for r in db.query(f"SELECT a.id FROM annotations a WHERE {COMPLETE_SQL} ORDER BY a.created_at DESC LIMIT 5")]
    return [annotations.detail(i, include_review=False) for i in ids]
