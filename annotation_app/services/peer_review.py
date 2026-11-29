"""
Peer (inter-annotator) review.

Per region, an admin picks a group of onboarded annotators and a quota for each. Generating
assignments samples each member's *accepted* annotations (up to their quota, seeded so it's
reproducible) and splits them among the other members. Assignments are explicit rows; ones
that already have a submitted review are kept when assignments are regenerated.
"""

import random

import db
from errors import bad_request, conflict, forbidden, not_found
from services import annotations, catalog
from util import dumps, loads, now_iso

# Question ids: (key, required). Scores are "1"–"5"; keys ending in _comment are free text.
PROMPT_QUESTIONS = [
    ("prompt_q1", True), ("prompt_q1_comment", False),
    ("prompt_q2", True), ("prompt_q2_comment", False),
    ("prompt_q3", True), ("prompt_q3_comment", True),
    ("prompt_q4", True), ("prompt_q4_comment", False),
]
FINAL_QUESTIONS = [
    ("ground_truth_q1", True), ("ground_truth_q1_comment", False),
    ("full_annotation_q1", True), ("full_annotation_q1_comment", True),
    ("full_annotation_q2", True), ("full_annotation_q2_comment", False),
    ("optional_comment", False),
]


def questions(detail: dict) -> list:
    """All questions for one annotation: 3 per model output (`<model>_<kind>_qN`) between the fixed ones."""
    per_output = [
        (f"{o['model']['key']}_{o['kind']}_q{n}{suffix}", True)
        for o in detail["outputs"]
        for n in (1, 2, 3)
        for suffix in ("", "_comment")
    ]
    return PROMPT_QUESTIONS + per_output + FINAL_QUESTIONS


# ============================================================ groups (admin)

def groups() -> list:
    members = db.query(
        """
        SELECT m.region_id, m.user_id, m.quota, u.username
        FROM peer_review_members m JOIN users u ON u.id = m.user_id
        ORDER BY u.username COLLATE NOCASE
        """
    )
    candidates = db.query(
        "SELECT id, username, region_id, onboarded, active FROM users WHERE role = 'annotator' ORDER BY username COLLATE NOCASE"
    )
    counts = {
        r["region_id"]: r for r in db.query(
            """
            SELECT a.region_id, COUNT(*) AS assigned,
                   SUM(CASE WHEN pr.id IS NULL THEN 0 ELSE 1 END) AS reviewed
            FROM peer_review_assignments pa
            JOIN annotations a ON a.id = pa.annotation_id
            LEFT JOIN peer_reviews pr ON pr.annotation_id = pa.annotation_id AND pr.reviewer_id = pa.reviewer_id
            GROUP BY a.region_id
            """
        )
    }
    return [
        {
            "region": {"id": r["id"], "name": r["name"], "active": r["active"]},
            "members": [
                {"user_id": m["user_id"], "username": m["username"], "quota": m["quota"]}
                for m in members if m["region_id"] == r["id"]
            ],
            "candidates": [
                {"id": c["id"], "username": c["username"], "onboarded": bool(c["onboarded"]), "active": bool(c["active"])}
                for c in candidates if c["region_id"] == r["id"]
            ],
            "assigned": (counts.get(r["id"]) or {}).get("assigned", 0),
            "reviewed": (counts.get(r["id"]) or {}).get("reviewed", 0) or 0,
        }
        for r in catalog.regions()
    ]


def save_group(region_id: int, members: list):
    if not catalog.region(region_id):
        raise not_found("Region")
    if len(members) == 1:
        raise bad_request("A peer-review group needs at least two annotators (or none).")
    eligible = {
        u["id"] for u in db.query(
            "SELECT id FROM users WHERE role = 'annotator' AND region_id = ? AND onboarded = 1 AND active = 1",
            (region_id,),
        )
    }
    for m in members:
        if m["user_id"] not in eligible:
            raise bad_request("Group members must be active, onboarded annotators from this region.")
    db.transaction([
        ("DELETE FROM peer_review_members WHERE region_id = ?", (region_id,)),
        *[("INSERT INTO peer_review_members (region_id, user_id, quota) VALUES (?, ?, ?)",
           (region_id, m["user_id"], m["quota"])) for m in members],
    ])


def generate_assignments(region_id: int, seed: str | None) -> dict:
    region = catalog.region(region_id)
    if not region:
        raise not_found("Region")
    members = db.query("SELECT user_id, quota FROM peer_review_members WHERE region_id = ? ORDER BY user_id", (region_id,))
    if len(members) < 2:
        raise bad_request("Add at least two annotators to this region's group first.")
    seed = (seed or "").strip() or region["name"]

    # Assignments that already have a review stay; the rest of this region's are replaced.
    kept = db.query(
        """
        SELECT pa.annotation_id, pa.reviewer_id FROM peer_review_assignments pa
        JOIN annotations a ON a.id = pa.annotation_id
        JOIN peer_reviews pr ON pr.annotation_id = pa.annotation_id AND pr.reviewer_id = pa.reviewer_id
        WHERE a.region_id = ?
        """,
        (region_id,),
    )
    kept_annotations = {k["annotation_id"] for k in kept}

    member_ids = [m["user_id"] for m in members]
    new = []
    for m in members:
        pool = [
            r["id"] for r in db.query(
                """
                SELECT id FROM annotations
                WHERE region_id = ? AND annotator_id = ? AND status = 'accepted'
                ORDER BY created_at, id
                """,
                (region_id, m["user_id"]),
            )
            if r["id"] not in kept_annotations
        ]
        if m["quota"] <= 0 or not pool:
            continue
        sample = pool if len(pool) <= m["quota"] else random.Random(f"{seed}:{m['user_id']}").sample(pool, m["quota"])
        sample.sort(key=pool.index)
        reviewers = [uid for uid in member_ids if uid != m["user_id"]]
        for i, annotation_id in enumerate(sample):
            new.append((annotation_id, reviewers[i % len(reviewers)]))

    now = now_iso()
    db.transaction([
        ("""
            DELETE FROM peer_review_assignments
            WHERE annotation_id IN (SELECT id FROM annotations WHERE region_id = ?)
              AND NOT EXISTS (SELECT 1 FROM peer_reviews pr
                              WHERE pr.annotation_id = peer_review_assignments.annotation_id
                                AND pr.reviewer_id = peer_review_assignments.reviewer_id)
         """, (region_id,)),
        *[("INSERT OR IGNORE INTO peer_review_assignments (annotation_id, reviewer_id, assigned_at) VALUES (?, ?, ?)",
           (a, r, now)) for a, r in new],
    ])
    return {"assigned": len(new), "kept": len(kept)}


# ============================================================ reviewing

def _check_access(user: dict):
    if not user["can_peer_review"]:
        raise forbidden("Peer review is available to onboarded annotators and admins.")


def queue(user: dict) -> list:
    _check_access(user)
    is_admin = user["role"] == "admin"
    rows = db.query(
        f"""
        SELECT DISTINCT a.id, a.created_at, r.name AS region, u.username AS annotator, p.base_prompt,
               EXISTS (SELECT 1 FROM peer_reviews pr WHERE pr.annotation_id = a.id AND pr.reviewer_id = ?) AS reviewed
        FROM peer_review_assignments pa
        JOIN annotations a ON a.id = pa.annotation_id
        JOIN prompts p ON p.id = a.prompt_id
        JOIN regions r ON r.id = a.region_id
        JOIN users u ON u.id = a.annotator_id
        WHERE {"a.annotator_id <> ?" if is_admin else "pa.reviewer_id = ?"}
        ORDER BY a.created_at
        """,
        (user["id"], user["id"]),
    )
    return [
        {
            "id": r["id"],
            "region": r["region"],
            "annotator": r["annotator"] if is_admin else None,
            "base_prompt": r["base_prompt"],
            "created_at": r["created_at"],
            "reviewed": bool(r["reviewed"]),
        }
        for r in rows
    ]


def _assigned(annotation_id: str, user: dict):
    """The annotation, if this user may review it (admins: any assigned annotation)."""
    _check_access(user)
    row = db.query_one("SELECT annotator_id, status FROM annotations WHERE id = ?", (annotation_id,))
    if not row:
        raise not_found("Annotation")
    if row["annotator_id"] == user["id"]:
        raise forbidden("You can't review your own annotation.")
    where = "annotation_id = ?" if user["role"] == "admin" else "annotation_id = ? AND reviewer_id = ?"
    params = (annotation_id,) if user["role"] == "admin" else (annotation_id, user["id"])
    if not db.query_one(f"SELECT 1 AS x FROM peer_review_assignments WHERE {where}", params):
        raise forbidden("This annotation isn't assigned to you.")
    if row["status"] != "accepted":
        raise forbidden("Only accepted annotations can be peer-reviewed.")


def get(annotation_id: str, user: dict) -> dict:
    _assigned(annotation_id, user)
    review = db.query_one(
        "SELECT answers FROM peer_reviews WHERE annotation_id = ? AND reviewer_id = ?", (annotation_id, user["id"])
    )
    return {
        "annotation": annotations.detail(annotation_id, include_review=False),
        "answers": loads(review["answers"], {}) if review else {},
        "locked": review is not None,
    }


def submit(annotation_id: str, user: dict, answers: dict):
    _assigned(annotation_id, user)
    detail = annotations.detail(annotation_id, include_review=False)
    clean, missing = {}, 0
    for key, required in questions(detail):
        raw = str(answers.get(key) or "").strip()
        if key.endswith("_comment"):
            clean[key] = raw[:5000]
            missing += required and not raw
        elif raw in ("1", "2", "3", "4", "5"):
            clean[key] = int(raw)
        else:
            clean[key] = None
            missing += required
    if missing:
        raise bad_request(f"Please answer every required question ({missing} missing).")
    try:
        db.execute(
            "INSERT INTO peer_reviews (annotation_id, reviewer_id, answers, submitted_at) VALUES (?, ?, ?, ?)",
            (annotation_id, user["id"], dumps(clean), now_iso()),
        )
    except db.IntegrityError:
        raise conflict("You've already submitted this review.")
