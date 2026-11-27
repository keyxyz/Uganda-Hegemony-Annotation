"""
Peer (inter-annotator) review: who may review, which annotations they're assigned,
and validation of submitted reviews.

Assignments are generated per region from PEER_REVIEW_ASSIGNMENT_CONFIGS (config.py)
and persisted in $DATA_DIR/peer_review_assignments.json so they stay stable.
"""

import json
import random
from collections import defaultdict

from config import MODEL_KEYS, MODEL_REVIEW_PREFIXES, PEER_REVIEW_ASSIGNMENT_CONFIGS, PEER_REVIEW_ASSIGNMENTS_PATH
from storage import KINDS, now_iso

ASSIGNMENTS_PATH = PEER_REVIEW_ASSIGNMENTS_PATH

# Review fields: (db column, required). Scores are 1–5; comment columns end in _comment.
PROMPT_FIELDS = [
    ("prompt_q1", True), ("prompt_q1_comment", False),
    ("prompt_q2", True), ("prompt_q2_comment", False),
    ("prompt_q3", True), ("prompt_q3_comment", True),
    ("prompt_q4", True), ("prompt_q4_comment", False),
]
FINAL_FIELDS = [
    ("ground_truth_q1", True), ("ground_truth_q1_comment", False),
    ("full_annotation_q1", True), ("full_annotation_q1_comment", True),
    ("full_annotation_q2", True), ("full_annotation_q2_comment", False),
    ("optional_comment", False),
]


def _output_fields():
    fields = []
    for model in MODEL_KEYS:
        for kind in KINDS:
            prefix = f"{MODEL_REVIEW_PREFIXES[model]}_{kind}"
            for q in ("q1", "q2", "q3"):
                fields += [(f"{prefix}_{q}", True), (f"{prefix}_{q}_comment", True)]
    return fields


REVIEW_FIELDS = PROMPT_FIELDS + _output_fields() + FINAL_FIELDS


def _norm(value) -> str:
    return " ".join(str(value or "").split()).casefold()


def is_accepted(record) -> bool:
    return _norm(record.get("isAccept")).replace(" ", "_") in {"yes", "accepted", "approved", "true", "1"}


def can_peer_review(user) -> bool:
    if not user:
        return False
    return user.get("role") == "admin" or (user.get("role") == "annotator" and user.get("onboarded"))


# ---------------------------------------------------------------- assignments

def _load_persisted():
    if not ASSIGNMENTS_PATH.exists():
        return {}
    try:
        data = json.loads(ASSIGNMENTS_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    return data if isinstance(data, dict) else {}


def _save_persisted(data):
    ASSIGNMENTS_PATH.parent.mkdir(parents=True, exist_ok=True)
    ASSIGNMENTS_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def _sorted(records):
    return sorted(records, key=lambda r: (str(r.get("timestamp") or ""), str(r.get("id") or "")))


def _dedupe(records):
    seen, out = set(), []
    for r in records:
        rid = str(r.get("id") or "").strip()
        if rid and rid not in seen:
            seen.add(rid)
            out.append(r)
    return out


def _generate_region_assignment(records, region, onboarded_usernames):
    """Seeded sample of each listed annotator's accepted work, split among the other listed annotators."""
    config = PEER_REVIEW_ASSIGNMENT_CONFIGS.get(_norm(region))
    if not config:
        return None

    seed = str(config.get("seed") or region)
    annotators = [_norm(u) for u in config.get("annotators", []) if _norm(u)]
    quotas = {_norm(u): int(q) for u, q in (config.get("per_annotator_quota") or {}).items()}

    by_creator = defaultdict(list)
    for r in records:
        creator = _norm(r.get("annotator_name"))
        if is_accepted(r) and _norm(r.get("region")) == _norm(region) and creator in onboarded_usernames:
            by_creator[creator].append(r)

    assignments = {a: [] for a in annotators}
    for creator in annotators:
        pool = _sorted(by_creator.get(creator, []))
        quota = quotas.get(creator, 0)
        if quota <= 0 or not pool:
            continue
        sample = pool if len(pool) <= quota else random.Random(f"{seed}:{creator}").sample(pool, quota)
        sample = _sorted(sample)
        others = [a for a in annotators if a != creator]
        if not others:
            continue
        base, extra = divmod(len(sample), len(others))
        start = 0
        for i, reviewer in enumerate(others):
            end = start + base + (1 if i < extra else 0)
            assignments[reviewer].extend(sample[start:end])
            start = end

    return {
        "selected_annotation_ids": list(dict.fromkeys(r["id"] for rs in assignments.values() for r in rs)),
        "assignments_by_reviewer": {k: [r["id"] for r in _dedupe(_sorted(v))] for k, v in assignments.items()},
        "generated_at": now_iso(),
    }


def _region_assignment(records, region, onboarded_usernames):
    key = _norm(region)
    if not key:
        return None
    persisted = _load_persisted()
    if isinstance(persisted.get(key), dict):
        return persisted[key]
    generated = _generate_region_assignment(records, region, onboarded_usernames)
    if generated:
        persisted[key] = generated
        _save_persisted(persisted)
    return generated


def assigned_records(records, user, onboarded_usernames):
    """Annotations this user should peer-review."""
    by_id = {str(r.get("id")): r for r in records}

    if user.get("role") == "admin":
        regions = set(_load_persisted().keys()) | set(PEER_REVIEW_ASSIGNMENT_CONFIGS.keys())
        ids = []
        for region in regions:
            assignment = _region_assignment(records, region, onboarded_usernames) or {}
            ids += assignment.get("selected_annotation_ids", [])
        picked = [by_id[i] for i in dict.fromkeys(ids) if i in by_id]
        return [r for r in _sorted(picked) if _norm(r.get("annotator_name")) != _norm(user["username"])]

    assignment = _region_assignment(records, user.get("region"), onboarded_usernames) or {}
    ids = (assignment.get("assignments_by_reviewer") or {}).get(_norm(user["username"]), [])
    return [by_id[i] for i in ids if i in by_id]


# ---------------------------------------------------------------- review payloads

def build_review_payload(answers: dict, user: dict, record: dict) -> dict:
    """Validate answers (keyed by DB column) and return a row for iaa_store.save_iaa_review."""
    answers = answers or {}
    payload = {
        "annotation_id": record["id"],
        "reviewer_name": user["username"],
        "reviewer_region": user.get("region") or "",
        "annotation_creator": record.get("annotator_name") or "",
        "review_timestamp": now_iso(),
        "editable": 0,
        "completed": 1,
        "admin_notes": None,
    }
    missing = []
    for column, required in REVIEW_FIELDS:
        raw = str(answers.get(column) or "").strip()
        if column.endswith("_comment") or column == "optional_comment":
            payload[column] = raw or None
            if required and not raw:
                missing.append(column)
        else:
            if raw in {"1", "2", "3", "4", "5"}:
                payload[column] = int(raw)
            else:
                payload[column] = None
                if required:
                    missing.append(column)
    if missing:
        raise ValueError(f"Please answer every required question ({len(missing)} missing).")
    return payload


def review_row_to_answers(row) -> dict:
    if not row:
        return {}
    return {
        column: ("" if row.get(column) is None else str(row.get(column)))
        for column, _ in REVIEW_FIELDS
    }
