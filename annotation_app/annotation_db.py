"""
SQLite store for annotation records (data/annotations.db by default;
override with the ANNOTATIONS_DB_PATH environment variable).

Each annotation is one row: a few indexed columns for querying plus the full
nested record as JSON, so adding axes or models needs no schema migration.
"""

import json
import os
import sqlite3
from contextlib import closing

from config import ANNOTATIONS_DB_PATH
from storage import normalize_record

_UPSERT_SQL = """
    INSERT INTO annotations
        (timestamp, annotator_name, region, is_accept, record_json, id)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
        timestamp = excluded.timestamp,
        annotator_name = excluded.annotator_name,
        region = excluded.region,
        is_accept = excluded.is_accept,
        record_json = excluded.record_json
"""


def connect():
    os.makedirs(os.path.dirname(ANNOTATIONS_DB_PATH), exist_ok=True)
    conn = sqlite3.connect(ANNOTATIONS_DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def initialize_annotation_storage():
    with closing(connect()) as conn, conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS annotations (
                seq INTEGER PRIMARY KEY AUTOINCREMENT,
                id TEXT NOT NULL UNIQUE,
                timestamp TEXT,
                annotator_name TEXT,
                region TEXT,
                is_accept TEXT,
                record_json TEXT NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_annotations_region ON annotations(region)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_annotations_annotator ON annotations(annotator_name)")


def _params(record: dict) -> tuple:
    return (
        record["timestamp"],
        record["annotator_name"],
        record["region"],
        record.get("isAccept", ""),
        json.dumps(record, ensure_ascii=False),
        record["id"],
    )


def load_annotation_records() -> list:
    """Return all records in insertion order."""
    with closing(connect()) as conn:
        rows = conn.execute("SELECT record_json FROM annotations ORDER BY seq").fetchall()
    return [json.loads(r["record_json"]) for r in rows]


def get_record(record_id: str):
    with closing(connect()) as conn:
        row = conn.execute("SELECT record_json FROM annotations WHERE id = ?", (record_id,)).fetchone()
    return json.loads(row["record_json"]) if row else None


def save_record(record: dict) -> dict:
    """Insert or overwrite a record (by id). Returns the normalised record that was stored."""
    normalized = normalize_record(record)
    with closing(connect()) as conn, conn:
        conn.execute(_UPSERT_SQL, _params(normalized))
    return normalized


def delete_records(record_ids) -> int:
    ids = [str(i) for i in record_ids if str(i).strip()]
    if not ids:
        return 0
    with closing(connect()) as conn, conn:
        cur = conn.execute(
            f"DELETE FROM annotations WHERE id IN ({','.join('?' for _ in ids)})", ids
        )
        return cur.rowcount


initialize_annotation_storage()
