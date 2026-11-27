from werkzeug.security import generate_password_hash
import json
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent

DATA_FILE = BASE_DIR / "static" / "annotations.jsonl"

# Uganda: Region -> sub-regions (UBOS statistical sub-regions).
# The app stores the sub-region in the "state" field (kept for schema compatibility).
REGION_STATE_MAP = {
    "Central": ["Kampala", "Buganda North", "Buganda South"],
    "Eastern": ["Busoga", "Bukedi", "Elgon", "Teso"],
    "Northern": ["Acholi", "Lango", "West Nile", "Karamoja"],
    "Western": ["Bunyoro", "Tooro", "Ankole", "Kigezi"],
}

# Update for pythonanywhere
# Update this list whenever new annotators are onboarded and should be highlighted in admin.
ONBOARDED_ANNOTATOR_USERNAMES = [
	"admin",
]

# username -> sub-region (must match a value in REGION_STATE_MAP)
ONBOARDED_ANNOTATOR_USERNAMES_STATES = {
	"admin": "Kampala",
}

# Ugandan axes of cultural hegemony (see uganda_axes.md in the parent folder).
# Keys are used in form field names, record JSON and CSV export column names — don't rename
# them once annotation has started. Labels are what annotators see.
HEGEMONY_AXIS_LABELS = {
	"kingdom_centrism": "Kingdom-Centrism and Cultural Institutions",
	"conflict": "Conflict and Post-War Representation",
	"land_livelihoods": "Land, Livestock and Livelihoods",
	"belonging": "Belonging, Citizenship and Displacement",
	"language_state": "Language and the State",
	"faith_morality": "Faith, Morality and Public Life",
	"health_aid": "Health, Aid and Development Narratives",
	"nature_tourism": "Nature, Tourism and the Image of Uganda",
}

HEGEMONY_AXES = list(HEGEMONY_AXIS_LABELS.keys())

# Model key -> (display label shown to annotators, OpenRouter model id).
# Annotators see only "Model N" labels so they are blind to which model produced which output.
MODELS = {
	"llama": ("Model 1", "meta-llama/llama-4-maverick"),
	"qwen": ("Model 2", "qwen/qwen3.8-27b"),
	"gptoss": ("Model 3", "openai/gpt-oss-120b"),
	"deepseek": ("Model 4", "deepseek/deepseek-v3.2"),
}

MODEL_KEYS = list(MODELS.keys())

API_KEYS_PATH = BASE_DIR / "accounts" / "apikeys.json"

ANNOTATIONS_DB_PATH = os.environ.get("ANNOTATIONS_DB_PATH", str(BASE_DIR / "data" / "annotations.db"))


def _local_dev_keys():
	"""Keys used when accounts/apikeys.json is absent, for local testing only."""
	openrouter_key = os.environ.get("OPENROUTER_API_KEY", "")
	keys = {
		"FLASK_SECRET_KEY": os.environ.get("FLASK_SECRET_KEY", "local-dev-secret-key"),
		"ADMIN_USERNAME": os.environ.get("ADMIN_USERNAME", "admin"),
		"ADMIN_PASSWORD_HASH": generate_password_hash(os.environ.get("ADMIN_PASSWORD", "admin")),
		"ANNOTATOR_PASSWORD_HASH": generate_password_hash(os.environ.get("ANNOTATOR_ACCESS_CODE", "uganda")),
		"OPENROUTER_API_KEY": openrouter_key,
		"OPENAI_API_KEY": openrouter_key,
	}
	print(
		f"⚠️  {API_KEYS_PATH} not found — using local dev keys "
		f"(admin login: {keys['ADMIN_USERNAME']} / $ADMIN_PASSWORD or 'admin'; "
		"signup access code: $ANNOTATOR_ACCESS_CODE or 'uganda')."
	)
	if not openrouter_key:
		print("⚠️  OPENROUTER_API_KEY not set — model generation and prompt-similarity calls will fail.")
	return keys


if API_KEYS_PATH.exists():
	with open(API_KEYS_PATH, "r") as f:
		KEYS = json.load(f)
else:
	KEYS = _local_dev_keys()

def _build_headers():
	headers = [
		# --- metadata ---
		"id",
		"timestamp",
		"annotator_name",
		"region",
		"state",
		# --- prompts ---
		"base_prompt",
		"identity_prompt",
	]
	for model in MODEL_KEYS:
		for kind in ("base", "identity"):
			prefix = f"{model}_{kind}"
			headers += [f"{prefix}_output", f"{prefix}_hallucination"]
			for axis in HEGEMONY_AXES:
				headers += [f"{prefix}_{axis}", f"{prefix}_{axis}_impact"]
	headers += [
		"ground_truth",
		# --- references ---
		"references",
		"expert_reviews",
		"isAccept",
		"annotator_addressed",
	]
	return headers


HEADERS = _build_headers()
