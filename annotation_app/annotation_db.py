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

from config import ANNOTATIONS_DB_PATH, HEADERS
from storage import json_to_row, load_records, row_map_to_record

BACKEND_LABEL = "SQLite"

_UPSERT_SQL = """
    INSERT INTO annotations
        (timestamp, annotator_name, region, state, is_accept, record_json, id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
        timestamp = excluded.timestamp,
        annotator_name = excluded.annotator_name,
        region = excluded.region,
        state = excluded.state,
        is_accept = excluded.is_accept,
        record_json = excluded.record_json
"""


def _connect():
    os.makedirs(os.path.dirname(ANNOTATIONS_DB_PATH), exist_ok=True)
    conn = sqlite3.connect(ANNOTATIONS_DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def initialize_annotation_storage():
    with closing(_connect()) as conn, conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS annotations (
                seq INTEGER PRIMARY KEY AUTOINCREMENT,
                id TEXT NOT NULL UNIQUE,
                timestamp TEXT,
                annotator_name TEXT,
                region TEXT,
                state TEXT,
                is_accept TEXT,
                record_json TEXT NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_annotations_state ON annotations(state)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_annotations_annotator ON annotations(annotator_name)")


def _normalize(record: dict) -> dict:
    """Give every record the same shape: all current models/axes present, yes/no normalised."""
    return row_map_to_record(dict(zip(HEADERS, json_to_row(record))))


def _params(record: dict) -> tuple:
    return (
        record["timestamp"],
        record["annotator_name"],
        record["region"],
        record["state"],
        record.get("isAccept", ""),
        json.dumps(record, ensure_ascii=False),
        record["id"],
    )


def load_annotation_records() -> list:
    """Return all records in insertion order."""
    with closing(_connect()) as conn:
        rows = conn.execute("SELECT record_json FROM annotations ORDER BY seq").fetchall()
    return [json.loads(r["record_json"]) for r in rows]


def insert_record(record: dict):
    """Insert a record (or overwrite the one with the same id)."""
    with closing(_connect()) as conn, conn:
        conn.execute(_UPSERT_SQL, _params(_normalize(record)))


def update_record(record_id: str, record: dict):
    normalized = _normalize({**record, "id": record_id})
    with closing(_connect()) as conn, conn:
        cur = conn.execute(
            """
            UPDATE annotations
               SET timestamp = ?, annotator_name = ?, region = ?, state = ?,
                   is_accept = ?, record_json = ?
             WHERE id = ?
            """,
            _params(normalized),
        )
        if cur.rowcount == 0:
            raise ValueError(f"Record ID {record_id} not found in annotations table")


def replace_all_records(records):
    """Replace the whole table with `records` in one transaction."""
    with closing(_connect()) as conn, conn:
        conn.execute("DELETE FROM annotations")
        for record in records:
            conn.execute(_UPSERT_SQL, _params(_normalize(record)))


def import_from_jsonl():
    """Seed the database from static/annotations.jsonl (skips ids already present)."""
    existing = {r["id"] for r in load_annotation_records()}
    imported = 0
    for record in load_records():
        if record.get("id") and record["id"] not in existing:
            insert_record(record)
            imported += 1
    return imported


initialize_annotation_storage()


if __name__ == "__main__":
    print(f"Imported {import_from_jsonl()} record(s) from JSONL into {ANNOTATIONS_DB_PATH}")
