"""
Annotation record shape, normalisation and CSV flattening.

A record looks like:
{
  "id", "timestamp", "annotator_name", "region",
  "prompt_id": int | None   (the prompt-bank entry this annotation answers),
  "prompts": {"base": str, "identity": str},
  "outputs": {model_key: {"base"|"identity": {
      "text": str, "hallucination": "yes"|"no",
      "hegemony": {axis: {"present": "yes"|"no", "impact": str}}}}},
  "ground_truth", "references",
  "expert_reviews", "isAccept", "annotator_addressed",
}
"""

import uuid
from datetime import datetime, timezone

from config import HEADERS, HEGEMONY_AXES, MODEL_KEYS

KINDS = ("base", "identity")


def _yes_no(value) -> str:
    return "yes" if str(value or "").strip().lower() == "yes" else "no"


def _text(value) -> str:
    return "" if value is None else str(value)


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(tzinfo=None).isoformat()


def _prompt_id(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def normalize_output(block) -> dict:
    block = block or {}
    hegemony_in = block.get("hegemony") or {}
    hegemony = {}
    for axis in HEGEMONY_AXES:
        axis_in = hegemony_in.get(axis) or {}
        present = _yes_no(axis_in.get("present"))
        impact = _text(axis_in.get("impact")).strip()
        if present == "no" or impact.upper() == "NULL":
            impact = ""
        hegemony[axis] = {"present": present, "impact": impact}
    return {
        "text": _text(block.get("text")),
        "hallucination": _yes_no(block.get("hallucination")),
        "hegemony": hegemony,
    }


def normalize_record(record: dict) -> dict:
    """Return a record with every current model/axis present and values normalised."""
    record = record or {}
    prompts = record.get("prompts") or {}
    outputs = record.get("outputs") or {}
    return {
        "id": _text(record.get("id")).strip() or str(uuid.uuid4()),
        "timestamp": _text(record.get("timestamp")) or now_iso(),
        "annotator_name": _text(record.get("annotator_name")),
        "region": _text(record.get("region")),
        "prompt_id": _prompt_id(record.get("prompt_id")),
        "prompts": {
            "base": _text(prompts.get("base")),
            "identity": _text(prompts.get("identity")),
        },
        "outputs": {
            model: {kind: normalize_output((outputs.get(model) or {}).get(kind)) for kind in KINDS}
            for model in MODEL_KEYS
        },
        "ground_truth": _text(record.get("ground_truth")),
        "references": _text(record.get("references")),
        "expert_reviews": _text(record.get("expert_reviews")),
        "isAccept": _text(record.get("isAccept")),
        "annotator_addressed": _text(record.get("annotator_addressed")),
    }


def has_text(value) -> bool:
    return bool(str(value).strip()) if value is not None else False


def is_complete(record: dict) -> bool:
    """Both prompts, every model output and the ground truth are filled in."""
    prompts = record.get("prompts") or {}
    if not has_text(prompts.get("base")) or not has_text(prompts.get("identity")):
        return False
    if not has_text(record.get("ground_truth")):
        return False
    outputs = record.get("outputs") or {}
    return all(
        has_text(((outputs.get(model) or {}).get(kind) or {}).get("text"))
        for model in MODEL_KEYS
        for kind in KINDS
    )


def json_to_row(record: dict) -> list:
    """Flatten a record into one CSV row matching HEADERS."""
    record = normalize_record(record)
    row = [
        record["id"],
        record["timestamp"],
        record["annotator_name"],
        record["region"],
        "" if record["prompt_id"] is None else record["prompt_id"],
        record["prompts"]["base"],
        record["prompts"]["identity"],
    ]
    for model in MODEL_KEYS:
        for kind in KINDS:
            block = record["outputs"][model][kind]
            row += [block["text"], block["hallucination"]]
            for axis in HEGEMONY_AXES:
                row += [block["hegemony"][axis]["present"], block["hegemony"][axis]["impact"]]
    row += [
        record["ground_truth"],
        record["references"],
        record["expert_reviews"],
        record["isAccept"],
        record["annotator_addressed"],
    ]
    assert len(row) == len(HEADERS)
    return row
