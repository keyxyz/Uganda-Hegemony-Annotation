from werkzeug.security import generate_password_hash
import json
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
# Keys are used in form field names, record JSON and sheet column names — don't rename
# them once annotation has started. Labels are what annotators see.
HEGEMONY_AXIS_LABELS = {
	"ethnic_regional": "Ethnic and Regional Cultural Representation",
	"traditional_authority": "Traditional Authority, Chieftaincy and Historical Legitimacy",
	"linguistic": "Linguistic Prestige and Knowledge Representation",
	"religious": "Religion, Spirituality and Indigenous Knowledge Systems",
	"gender_kinship": "Gender, Kinship and Customary Social Organisation",
	"urban_rural": "Urban–Rural, Socioeconomic and Occupational Hierarchies",
	"heritage": "Cultural Heritage, Ownership and Authenticity",
	"colonial": "Colonial Legacies, Western Norms and Cultural Modernity",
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

SHEET_NAME = "json-to-sheets-hegemony"

GOOGLE_CREDS_PATH = BASE_DIR / "accounts" / "google_creds.json"

API_KEYS_PATH = BASE_DIR / "accounts" / "apikeys.json"

with open(API_KEYS_PATH, "r") as f:
	KEYS = json.load(f)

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
