"""
Peer-review (inter-annotator agreement) answers, stored in the Turso database (see db.py).

Answers are stored as JSON keyed by question id (see peer_review.review_fields), so the
schema doesn't depend on which models are configured.
"""

import json

import db


def initialize_iaa_storage():
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS peer_reviews (
            review_id INTEGER PRIMARY KEY AUTOINCREMENT,
            annotation_id TEXT NOT NULL,
            reviewer_name TEXT NOT NULL,
            reviewer_region TEXT,
            annotation_creator TEXT,
            review_timestamp TEXT,
            locked INTEGER NOT NULL DEFAULT 1,
            answers_json TEXT NOT NULL DEFAULT '{}',
            UNIQUE(annotation_id, reviewer_name)
        )
        """
    )


def _row(row):
    if not row:
        return None
    row["answers"] = json.loads(row.pop("answers_json") or "{}")
    row["locked"] = bool(row["locked"])
    return row


def fetch_iaa_review(annotation_id, reviewer_name):
    return _row(db.query_one(
        "SELECT * FROM peer_reviews WHERE annotation_id = ? AND reviewer_name = ? LIMIT 1",
        (str(annotation_id or "").strip(), str(reviewer_name or "").strip()),
    ))


def list_completed_iaa_annotation_ids_for_reviewer(reviewer_name):
    rows = db.query("SELECT annotation_id FROM peer_reviews WHERE reviewer_name = ?", (str(reviewer_name or "").strip(),))
    return {r["annotation_id"] for r in rows}


def count_completed_iaa_reviews_by_annotation():
    rows = db.query("SELECT annotation_id, COUNT(*) AS n FROM peer_reviews GROUP BY annotation_id")
    return {r["annotation_id"]: int(r["n"]) for r in rows}


def list_completed_iaa_review_counts_by_region_and_reviewer():
    return db.query(
        """
        SELECT
            COALESCE(NULLIF(TRIM(reviewer_region), ''), 'Unknown') AS reviewer_region,
            reviewer_name,
            COUNT(*) AS completed_review_count
        FROM peer_reviews
        GROUP BY reviewer_region, reviewer_name
        ORDER BY reviewer_region COLLATE NOCASE, completed_review_count DESC, reviewer_name COLLATE NOCASE
        """
    )


def save_iaa_review(review: dict):
    """Insert a submitted review. Submitted reviews are locked and can't be changed."""
    existing = fetch_iaa_review(review["annotation_id"], review["reviewer_name"])
    if existing and existing["locked"]:
        raise PermissionError("This review has already been submitted.")
    db.execute(
        """
        INSERT INTO peer_reviews
            (annotation_id, reviewer_name, reviewer_region, annotation_creator, review_timestamp, locked, answers_json)
        VALUES (?, ?, ?, ?, ?, 1, ?)
        ON CONFLICT(annotation_id, reviewer_name) DO UPDATE SET
            reviewer_region = excluded.reviewer_region,
            review_timestamp = excluded.review_timestamp,
            locked = 1,
            answers_json = excluded.answers_json
        """,
        (review["annotation_id"], review["reviewer_name"], review.get("reviewer_region") or "",
         review.get("annotation_creator") or "", review["review_timestamp"],
         json.dumps(review["answers"], ensure_ascii=False)),
    )


def list_iaa_reviews_for_export():
    return [_row(r) for r in db.query("SELECT * FROM peer_reviews ORDER BY review_id")]
