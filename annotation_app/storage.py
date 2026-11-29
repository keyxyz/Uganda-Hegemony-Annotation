"""
Annotation record shape, normalisation and CSV flattening.

A record looks like:
{
  "id", "timestamp", "annotator_name", "region",
  "prompt_id": int | None   (the prompt-bank entry this annotation answers),
  "prompts": {"base": str, "identity": str},
  "outputs": {model_key: {"base"|"identity": {
      "text": str, "hallucination": "yes"|"no",
      "hegemony": {axis_key: {"present": "yes"|"no", "impact": str}}}}},
  "ground_truth", "references",
  "expert_reviews", "isAccept", "annotator_addressed",
}

Models and axes are configured in the database (catalog.py). A record keeps the models
it was created with, and every axis it has ever been tagged with, even if an admin later
deactivates that model or axis.
"""

import uuid
from datetime import datetime, timezone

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


def normalize_output(block, axis_keys=()) -> dict:
    """Normalise one model output. Ensures `axis_keys` exist and keeps any other tagged axes."""
    block = block or {}
    hegemony_in = block.get("hegemony") or {}
    hegemony = {}
    for axis in dict.fromkeys([*axis_keys, *hegemony_in.keys()]):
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


def normalize_record(record: dict, model_keys=None, axis_keys=()) -> dict:
    """
    Return a cleaned record.
    model_keys: the models this record has outputs for (default: the ones already in it).
    axis_keys:  axes every output should list (others already present are kept).
    """
    record = record or {}
    prompts = record.get("prompts") or {}
    outputs = record.get("outputs") or {}
    models = list(model_keys) if model_keys is not None else list(outputs.keys())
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
            model: {kind: normalize_output((outputs.get(model) or {}).get(kind), axis_keys) for kind in KINDS}
            for model in models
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
    """Both prompts, every model output in the record, and the ground truth are filled in."""
    prompts = record.get("prompts") or {}
    if not has_text(prompts.get("base")) or not has_text(prompts.get("identity")):
        return False
    if not has_text(record.get("ground_truth")):
        return False
    outputs = record.get("outputs") or {}
    if not outputs:
        return False
    return all(
        has_text(((outputs.get(model) or {}).get(kind) or {}).get("text"))
        for model in outputs
        for kind in KINDS
    )


def csv_headers(model_keys, axis_keys) -> list:
    headers = ["id", "timestamp", "annotator_name", "region", "prompt_id", "base_prompt", "identity_prompt"]
    for model in model_keys:
        for kind in KINDS:
            prefix = f"{model}_{kind}"
            headers += [f"{prefix}_output", f"{prefix}_hallucination"]
            for axis in axis_keys:
                headers += [f"{prefix}_{axis}", f"{prefix}_{axis}_impact"]
    return headers + ["ground_truth", "references", "expert_reviews", "isAccept", "annotator_addressed"]


def json_to_row(record: dict, model_keys, axis_keys) -> list:
    """Flatten a record into one CSV row matching csv_headers(model_keys, axis_keys)."""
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
    empty_block = {"text": "", "hallucination": "", "hegemony": {}}
    for model in model_keys:
        for kind in KINDS:
            block = (record["outputs"].get(model) or {}).get(kind) or empty_block
            row += [block["text"], block["hallucination"] if model in record["outputs"] else ""]
            for axis in axis_keys:
                tag = block["hegemony"].get(axis) or {}
                row += [tag.get("present", ""), tag.get("impact", "")]
    return row + [
        record["ground_truth"],
        record["references"],
        record["expert_reviews"],
        record["isAccept"],
        record["annotator_addressed"],
    ]
