"""
Database schema, as ordered migrations. `migrate()` applies the ones not yet recorded in
schema_migrations; it runs once at startup. Append new migrations — never edit applied ones.

Foreign keys document the relations; deletes of child rows are done explicitly in
transactions because remote libSQL connections don't reliably enforce FK pragmas.
"""

import db
from util import now_iso

MIGRATIONS = [
    (1, [
        """
        CREATE TABLE regions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE COLLATE NOCASE,
            active INTEGER NOT NULL DEFAULT 1,
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        )
        """,
        """
        CREATE TABLE models (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            key TEXT NOT NULL UNIQUE,
            label TEXT NOT NULL,
            provider_model TEXT NOT NULL,
            params TEXT NOT NULL DEFAULT '{}',
            active INTEGER NOT NULL DEFAULT 1,
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        )
        """,
        """
        CREATE TABLE axes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            key TEXT NOT NULL UNIQUE,
            label TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            look_for TEXT NOT NULL DEFAULT '[]',
            example TEXT NOT NULL DEFAULT '',
            active INTEGER NOT NULL DEFAULT 1,
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        )
        """,
        """
        CREATE TABLE mechanisms (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            sort_order INTEGER NOT NULL DEFAULT 0
        )
        """,
        """
        CREATE TABLE settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at TEXT,
            updated_by INTEGER REFERENCES users(id)
        )
        """,
        """
        CREATE TABLE users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('admin', 'annotator')),
            region_id INTEGER REFERENCES regions(id),
            onboarded INTEGER NOT NULL DEFAULT 1,
            active INTEGER NOT NULL DEFAULT 1,
            must_change_password INTEGER NOT NULL DEFAULT 1,
            profile TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL,
            created_by INTEGER REFERENCES users(id),
            last_login_at TEXT
        )
        """,
        """
        CREATE TABLE prompts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            base_prompt TEXT NOT NULL,
            identity_prompt TEXT NOT NULL,
            notes TEXT NOT NULL DEFAULT '',
            active INTEGER NOT NULL DEFAULT 1,
            max_annotations INTEGER CHECK (max_annotations IS NULL OR max_annotations > 0),
            created_at TEXT NOT NULL,
            created_by INTEGER REFERENCES users(id),
            updated_at TEXT
        )
        """,
        """
        CREATE TABLE annotations (
            id TEXT PRIMARY KEY,
            prompt_id INTEGER NOT NULL REFERENCES prompts(id),
            annotator_id INTEGER NOT NULL REFERENCES users(id),
            region_id INTEGER NOT NULL REFERENCES regions(id),
            ground_truth TEXT NOT NULL DEFAULT '',
            reference_links TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'accepted', 'needs_changes', 'rejected')),
            review_comment TEXT NOT NULL DEFAULT '',
            reviewed_by INTEGER REFERENCES users(id),
            reviewed_at TEXT,
            feedback_addressed INTEGER,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE (prompt_id, annotator_id)
        )
        """,
        "CREATE INDEX idx_annotations_annotator ON annotations(annotator_id)",
        "CREATE INDEX idx_annotations_region ON annotations(region_id)",
        "CREATE INDEX idx_annotations_status ON annotations(status)",
        """
        CREATE TABLE outputs (
            annotation_id TEXT NOT NULL REFERENCES annotations(id),
            model_id INTEGER NOT NULL REFERENCES models(id),
            kind TEXT NOT NULL CHECK (kind IN ('base', 'identity')),
            text TEXT NOT NULL DEFAULT '',
            hallucination INTEGER NOT NULL DEFAULT 0,
            generated_at TEXT,
            PRIMARY KEY (annotation_id, model_id, kind)
        )
        """,
        """
        CREATE TABLE output_tags (
            annotation_id TEXT NOT NULL,
            model_id INTEGER NOT NULL,
            kind TEXT NOT NULL,
            axis_id INTEGER NOT NULL REFERENCES axes(id),
            reason TEXT NOT NULL DEFAULT '',
            PRIMARY KEY (annotation_id, model_id, kind, axis_id),
            FOREIGN KEY (annotation_id, model_id, kind) REFERENCES outputs(annotation_id, model_id, kind)
        )
        """,
        """
        CREATE TABLE peer_review_members (
            region_id INTEGER NOT NULL REFERENCES regions(id),
            user_id INTEGER NOT NULL REFERENCES users(id),
            quota INTEGER NOT NULL DEFAULT 0 CHECK (quota >= 0),
            PRIMARY KEY (region_id, user_id)
        )
        """,
        """
        CREATE TABLE peer_review_assignments (
            annotation_id TEXT NOT NULL REFERENCES annotations(id),
            reviewer_id INTEGER NOT NULL REFERENCES users(id),
            assigned_at TEXT NOT NULL,
            PRIMARY KEY (annotation_id, reviewer_id)
        )
        """,
        "CREATE INDEX idx_assignments_reviewer ON peer_review_assignments(reviewer_id)",
        """
        CREATE TABLE peer_reviews (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            annotation_id TEXT NOT NULL REFERENCES annotations(id),
            reviewer_id INTEGER NOT NULL REFERENCES users(id),
            answers TEXT NOT NULL,
            submitted_at TEXT NOT NULL,
            UNIQUE (annotation_id, reviewer_id)
        )
        """,
    ]),
]


def _applied():
    return {r["version"] for r in db.query("SELECT version FROM schema_migrations")}


def migrate():
    db.execute("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)")
    applied = _applied()
    if not applied and db.query_one("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'annotations'"):
        raise RuntimeError(
            "This database has tables from the previous (Flask) version of the app. "
            "Point TURSO_DATABASE_URL at a new, empty database."
        )
    for version, statements in MIGRATIONS:
        if version in applied:
            continue
        try:
            db.transaction([
                *[(sql, ()) for sql in statements],
                ("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)", (version, now_iso())),
            ])
        except db.DatabaseError:
            # Another worker starting at the same time may have applied it first.
            if version not in _applied():
                raise
