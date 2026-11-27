import json
import uuid
import os
from datetime import datetime
from config import DATA_FILE, HEGEMONY_AXES, MODEL_KEYS


# =====================================================
# JSONL WRITE / REWRITE
# =====================================================

def write_jsonl(record):
    print("🔥 write_jsonl CALLED", record["id"])
    with open(DATA_FILE, "a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")

def rewrite_jsonl(records):
    with open(DATA_FILE, "w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")


def load_records():
    records = []
    if not os.path.exists(DATA_FILE):
        return records

    with open(DATA_FILE, "r", encoding="utf-8") as f:
        for line in f:
            try:
                records.append(json.loads(line))
            except json.JSONDecodeError:
                continue
    return records


# =====================================================
# FLAT ROW -> RECORD
# =====================================================

def _normalize_yes_no(value: str) -> str:
    return "yes" if str(value).strip().lower() == "yes" else "no"


def row_map_to_record(row_map: dict) -> dict:
    record = {
        "id": str(row_map.get("id", "")).strip(),
        "timestamp": row_map.get("timestamp", ""),
        "annotator_name": row_map.get("annotator_name", ""),
        "region": row_map.get("region", ""),
        "state": row_map.get("state", ""),
        "prompts": {
            "base": row_map.get("base_prompt", ""),
            "identity": row_map.get("identity_prompt", ""),
        },
        "outputs": {},
        "ground_truth": row_map.get("ground_truth", ""),
        "references": row_map.get("references", ""),
        "expert_reviews": row_map.get("expert_reviews", ""),
        "isAccept": row_map.get("isAccept", ""),
        "annotator_addressed": row_map.get("annotator_addressed", ""),
    }

    for model in MODEL_KEYS:
        record["outputs"][model] = {}
        for kind in ["base", "identity"]:
            prefix = f"{model}_{kind}"
            hegemony = {}

            for axis in HEGEMONY_AXES:
                present = _normalize_yes_no(row_map.get(f"{prefix}_{axis}", "no"))
                impact = row_map.get(f"{prefix}_{axis}_impact", "")
                if present == "no":
                    impact = ""
                hegemony[axis] = {
                    "present": present,
                    "impact": impact,
                }

            record["outputs"][model][kind] = {
                "text": row_map.get(f"{prefix}_output", ""),
                "hallucination": _normalize_yes_no(row_map.get(f"{prefix}_hallucination", "no")),
                "hegemony": hegemony,
            }

    return record


# =====================================================
# HEGEMONY EXTRACTION
# =====================================================

def extract_hegemony(form, prefix):
    """
    prefix examples:
      - llama_base
      - llama_identity
      - qwen_base
      - qwen_identity
      - gptoss_base
      - gptoss_identity
      - deepseek_base
      - deepseek_identity
    """

    result = {}

    for axis in HEGEMONY_AXES:
        # NOTE: matches your HTML exactly (axis + "hegemony")
        present = form.get(
            f"{prefix}_{axis}_hegemony",
            "no"
        )

        impact = form.get(
            f"{prefix}_{axis}_impact",
            ""
        ).strip()

        if present == "no" or impact == "" or impact.upper() == "NULL":
            impact = ""

        result[axis] = {
            "present": present,
            "impact": impact
        }

    return result


# =====================================================
# RECORD BUILDER (CANONICAL)
# =====================================================

def build_record(form):
    print("BUILDING 🪭🪭🪭🪭🪭🪭 RECORD")
    return {
            "id": str(uuid.uuid4()),
            "timestamp": datetime.utcnow().isoformat(),

            "annotator_name": form["annotator_name"],
            "region": form["region"],
            "state": form["state"],

            "prompts": {
                "base": form.get("base_prompt"),
                "identity": form.get("identity_primed_prompt"),
            },

            "outputs": {
                "llama": {
                    "base": {
                        "text": form.get("llama_base_output"),
                        "hallucination": "yes" if form.get("llama_base_hallucination") == "yes" else "no",
                        "hegemony": extract_hegemony(form, "llama_base")
                    },
                    "identity": {
                        "text": form.get("llama_identity_output"),
                        "hallucination": "yes" if form.get("llama_identity_hallucination") == "yes" else "no",
                        "hegemony": extract_hegemony(form, "llama_identity")
                    },
                },

                "qwen": {
                    "base": {
                        "text": form.get("qwen_base_output"),
                        "hallucination": "yes" if form.get("qwen_base_hallucination") == "yes" else "no",
                        "hegemony": extract_hegemony(form, "qwen_base")
                    },
                    "identity": {
                        "text": form.get("qwen_identity_output"),
                        "hallucination": "yes" if form.get("qwen_identity_hallucination") == "yes" else "no",
                        "hegemony": extract_hegemony(form, "qwen_identity")
                    },
                },

                "gptoss": {
                    "base": {
                        "text": form.get("gptoss_base_output"),
                        "hallucination": "yes" if form.get("gptoss_base_hallucination") == "yes" else "no",
                        "hegemony": extract_hegemony(form, "gptoss_base")
                    },
                    "identity": {
                        "text": form.get("gptoss_identity_output"),
                        "hallucination": "yes" if form.get("gptoss_identity_hallucination") == "yes" else "no",
                        "hegemony": extract_hegemony(form, "gptoss_identity")
                    },
                },

                "deepseek": {
                    "base": {
                        "text": form.get("deepseek_base_output"),
                        "hallucination": "yes" if form.get("deepseek_base_hallucination") == "yes" else "no",
                        "hegemony": extract_hegemony(form, "deepseek_base")
                    },
                    "identity": {
                        "text": form.get("deepseek_identity_output"),
                        "hallucination": "yes" if form.get("deepseek_identity_hallucination") == "yes" else "no",
                        "hegemony": extract_hegemony(form, "deepseek_identity")
                    },
                }
            },

            "ground_truth": form.get("ground_truth"),
            "references": form.get("references", ""),
            "expert_reviews": form.get("expert_reviews", ""),
            "isAccept": form.get("isAccept", ""),
            "annotator_addressed": form.get("annotator_addressed", ""),
        }

# =====================================================
# FLAT ROW (CSV EXPORT)
# =====================================================

def json_to_row(record):
    row = []

    # --- metadata ---
    row.extend([
        record["id"],
        record["timestamp"],
        record["annotator_name"],
        record["region"],
        record["state"],
    ])

    # --- prompts ---
    row.extend([
        record["prompts"]["base"],
        record["prompts"]["identity"],
    ])

    def append_output(block):
        """
        block = {
          "text": "...",
          "hallucination": "...",
          "hegemony": {
              axis: { "present": "yes/no", "impact": str }
          }
        }
        """

        # 1️⃣ text
        row.append(block.get("text", ""))

        # 2️⃣ hallucination
        row.append(block.get("hallucination", ""))

        # 3️⃣ hegemony axes
        for axis in HEGEMONY_AXES:
            axis_data = block["hegemony"].get(axis, {})
            row.append(axis_data.get("present", "no"))
            row.append(axis_data.get("impact", ""))

    # ========= GEMINI =========
    append_output(record["outputs"]["llama"]["base"])
    append_output(record["outputs"]["llama"]["identity"])

    # ========= GPT =========
    append_output(record["outputs"]["qwen"]["base"])
    append_output(record["outputs"]["qwen"]["identity"])

    # ========= LLAMA =========
    append_output(record["outputs"]["gptoss"]["base"])
    append_output(record["outputs"]["gptoss"]["identity"])

    # ========= DeepSeek =========
    append_output(record["outputs"]["deepseek"]["base"])
    append_output(record["outputs"]["deepseek"]["identity"])

    # --- ground truth ---
    row.append(record.get("ground_truth", ""))

    # --- references ---
    row.append(record.get("references", ""))

    # --- expert review metadata ---
    row.append(record.get("expert_reviews", ""))
    row.append(record.get("isAccept", ""))
    row.append(record.get("annotator_addressed", ""))

    return row
