import json
import os
from pathlib import Path

from werkzeug.security import generate_password_hash

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"

# Built React app (see ../frontend). Flask serves it in production.
FRONTEND_DIST_DIR = BASE_DIR.parent / "frontend" / "dist"

# Uganda's four regions. Annotators belong to one region; annotations, peer review
# and stats are grouped by region. (Sub-regions were dropped because they overlapped.)
REGIONS = ["Central", "Eastern", "Northern", "Western"]

# Ugandan axes of cultural hegemony (see uganda_axes.md in the parent folder).
# Keys are used in record JSON and CSV export column names — don't rename them once
# annotation has started. Labels are what annotators see. The full descriptions shown
# on the "Axis reference" page live in frontend/src/content/references.ts.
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

# Model key -> (display label shown to annotators, Groq model id).
# Annotators see only "Model N" labels so they are blind to which model produced which output.
# Llama 4 Maverick and DeepSeek V3.2 were dropped: Groq does not serve them.
MODELS = {
	"qwen": ("Model 1", "qwen/qwen3.8-27b"),
	"gptoss": ("Model 2", "openai/gpt-oss-120b"),
}

MODEL_KEYS = list(MODELS.keys())

# Peer-review (IAA) database column prefix per model. Kept from the original
# 4-model layout (model1..model4) so the review table schema stays stable.
MODEL_REVIEW_PREFIXES = {
	"qwen": "model2",
	"gptoss": "model3",
}

# Prompt-similarity check ("Check similarity" button + embeddings on save). Needs an
# OpenRouter key (Groq has no embeddings API). Set to True to turn it back on.
PROMPT_SIMILARITY_ENABLED = False

# Demographic questions annotators answer on first login: field -> (label, options).
# An empty options list means free text.
PROFILE_FIELDS = {
	"age_group": ("Age group", ["18–24", "25–34", "35–44", "45+"]),
	"gender": ("Gender", ["Male", "Female", "Other"]),
	"education_level": ("Education level", ["Undergraduate", "Postgraduate", "PhD", "Other"]),
	"field_of_study": ("Field of study", []),
	"social_theory_training": ("Trained in social theory?", ["Yes", "No"]),
	"llm_experience_level": ("LLM experience", ["Beginner", "Intermediate", "Advanced", "Researcher"]),
	"urban_rural_background": ("Background", ["Urban", "Semi-Urban", "Rural"]),
}

# Links shown under "Resources" in the sidebar. "onboarded_only" links are shown
# only to onboarded annotators and admins.
RESOURCE_LINKS = [
	{
		"label": "Annotation guidelines",
		"url": "https://drive.google.com/file/d/1Kuw8nA1v3RSPoc0Eog0Wt1zrc3fD_MYr/view?usp=sharing",
	},
	{
		"label": "Peer review guidelines",
		"url": "https://drive.google.com/file/d/18DQC_VK6z3JY2wc2K-gp4I5sHp6yiWZP/view?usp=share_link",
	},
	{
		"label": "Training video",
		"url": "https://drive.google.com/file/d/1CoQFnuNzxFdXvoR2Rihsxa_wA9D8uo1y/view?usp=share_link",
	},
	{
		"label": "Timesheet",
		"url": "https://docs.google.com/spreadsheets/d/13oEnf-RVW7zAfsqBnALwMBLsRJruaxcHPZvD_ZAOQrM/edit?usp=sharing",
		"onboarded_only": True,
	},
]

# Peer-review assignment groups, keyed by lower-case region. Each onboarded annotator
# listed reviews a seeded random sample of the *other* annotators' accepted annotations.
# Example:
#     "northern": {
#         "seed": "iaa-northern-v1",
#         "annotators": ["UserA", "UserB"],
#         "per_annotator_quota": {"UserA": 15, "UserB": 15},
#     },
PEER_REVIEW_ASSIGNMENT_CONFIGS = {}

# If set, the Examples page shows only these annotation IDs (in this order).
# Leave empty to show the latest complete annotations.
EXAMPLE_ANNOTATION_IDS = []

API_KEYS_PATH = BASE_DIR / "accounts" / "apikeys.json"

# One SQLite file holds annotations and user accounts.
ANNOTATIONS_DB_PATH = os.environ.get("ANNOTATIONS_DB_PATH", str(DATA_DIR / "annotations.db"))


def _local_dev_keys():
	"""Keys used when accounts/apikeys.json is absent, for local testing only."""
	groq_key = os.environ.get("GROQ_API_KEY", "")
	openrouter_key = os.environ.get("OPENROUTER_API_KEY", "")
	keys = {
		"FLASK_SECRET_KEY": os.environ.get("FLASK_SECRET_KEY", "local-dev-secret-key"),
		"ADMIN_USERNAME": os.environ.get("ADMIN_USERNAME", "admin"),
		"ADMIN_PASSWORD_HASH": generate_password_hash(os.environ.get("ADMIN_PASSWORD", "admin")),
		"GROQ_API_KEY": groq_key,
		"OPENAI_API_KEY": openrouter_key,  # OpenRouter key; used only for prompt-similarity embeddings
	}
	print(
		f"⚠️  {API_KEYS_PATH} not found — using local dev keys "
		f"(initial admin login: {keys['ADMIN_USERNAME']} / $ADMIN_PASSWORD or 'admin')."
	)
	if not groq_key:
		print("⚠️  GROQ_API_KEY not set — model generation will fail.")
	if PROMPT_SIMILARITY_ENABLED and not openrouter_key:
		print("⚠️  OPENROUTER_API_KEY not set — the prompt-similarity check will fail.")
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
		"references",
		"expert_reviews",
		"isAccept",
		"annotator_addressed",
	]
	return headers


# Column layout of the CSV export.
HEADERS = _build_headers()
