"""Annotators' saved prompt ideas ("Notes"), stored in the main SQLite file."""

from contextlib import closing

from annotation_db import connect
from storage import now_iso


def _init():
    with closing(connect()) as conn, conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL COLLATE NOCASE,
                prompt TEXT NOT NULL,
                region TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_notes_username ON notes(username)")


def list_notes(username, limit=500):
    with closing(connect()) as conn:
        rows = conn.execute(
            "SELECT id, prompt, region, created_at FROM notes WHERE username = ? ORDER BY id DESC LIMIT ?",
            (username, int(limit)),
        ).fetchall()
    return [dict(r) for r in rows]


def save_note(username, prompt, region=""):
    clean_prompt = str(prompt or "").strip()
    if not clean_prompt:
        raise ValueError("Prompt cannot be empty.")
    with closing(connect()) as conn, conn:
        cur = conn.execute(
            "INSERT INTO notes (username, prompt, region, created_at) VALUES (?, ?, ?, ?)",
            (username, clean_prompt, str(region or "").strip(), now_iso()),
        )
        note_id = cur.lastrowid
    return {"id": note_id, "prompt": clean_prompt, "region": region, "created_at": now_iso()}


def delete_note(username, note_id):
    try:
        parsed = int(note_id)
    except (TypeError, ValueError):
        return False
    with closing(connect()) as conn, conn:
        cur = conn.execute("DELETE FROM notes WHERE id = ? AND username = ?", (parsed, username))
        return cur.rowcount > 0


_init()
