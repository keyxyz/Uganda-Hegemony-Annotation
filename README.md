# Cultural Hegemony Annotation Portal

A Flask-based web application for studying **cultural hegemony in LLM outputs**.  
Annotators submit prompts, view responses from multiple LLMs, and tag each response for the presence and impact of **Ugandan** cultural hegemony across eight axes. The portal supports annotation campaigns across Uganda's sub-regions, expert review workflows, and inter-annotator agreement (IAA) reviews.

---

## Table of Contents

- [Cultural Hegemony Annotation Portal](#cultural-hegemony-annotation-portal)
  - [Table of Contents](#table-of-contents)
  - [What This Project Does](#what-this-project-does)
  - [Architecture Overview](#architecture-overview)
  - [Prerequisites](#prerequisites)
  - [Setup](#setup)
    - [1. Clone the Repository](#1-clone-the-repository)
    - [2. Set Up Credentials](#2-set-up-credentials)
      - [`accounts/google_creds.json`](#accountsgoogle_credsjson)
      - [`accounts/apikeys.json`](#accountsapikeysjson)
    - [3. Configure the Application](#3-configure-the-application)
      - [Region → State Map](#region--state-map)
      - [Google Sheet](#google-sheet)
      - [Hegemony Axes](#hegemony-axes)
      - [Headers](#headers)
      - [Onboarded Annotators](#onboarded-annotators)
    - [4. Run the Application](#4-run-the-application)
  - [Adapting for Your Own Study](#adapting-for-your-own-study)
    - [Change Geographical Region / State Map](#change-geographical-region--state-map)
    - [Change LLM Models](#change-llm-models)
    - [Change Hegemony Axes](#change-hegemony-axes)
    - [Change Onboarded Annotators](#change-onboarded-annotators)
    - [Change Inter-Annotator Review Config](#change-inter-annotator-review-config)
    - [Change Prompt Similarity Thresholds](#change-prompt-similarity-thresholds)
    - [Change Styling / Templates](#change-styling--templates)
  - [User Roles \& Workflow](#user-roles--workflow)
    - [Roles](#roles)
    - [Full Workflow](#full-workflow)
  - [Data Storage](#data-storage)
  - [API Endpoints](#api-endpoints)
    - [Core Annotation](#core-annotation)
    - [LLM Generation](#llm-generation)
    - [Admin](#admin)
    - [Inter-Annotator Review](#inter-annotator-review)
    - [Notes \& Similarity](#notes--similarity)
  - [Common Tasks](#common-tasks)
    - [Admin Access](#admin-access)
    - [Export Data](#export-data)
    - [Delete Records](#delete-records)
    - [Inter-Annotator Review via SQLite](#inter-annotator-review-via-sqlite)
  - [Troubleshooting](#troubleshooting)
  - [License](#license)
  - [Contact](#contact)

---

## What This Project Does

This portal enables a structured annotation workflow:

1. **Annotators** write two prompt variants: a *base* (neutral) prompt and an *identity-primed* prompt (e.g. "As a person from Gulu, …").
2. The portal calls **4 LLMs** to generate responses for each prompt variant (8 total outputs per annotation).
3. Annotators **tag each output** for the presence of cultural hegemony across 8 axes (see [Hegemony Axes](#hegemony-axes)) and write a free-text **impact description**.
4. Annotators provide a **ground truth** assessment and optional **references**.
5. An **admin/expert reviewer** validates annotations, marking them as accepted, rejected, or needing restructuring.
6. **Peer reviewers** (inter-annotator agreement) score each other's annotations on prompt quality, model output quality, and overall assessment.

All data is synced to **Google Sheets** (for collaborative access) and a **local JSONL file** (as fallback).

---

## Architecture Overview

```
annotation_app/
├── app.py               → Flask application (~1850 lines), all routes & business logic
├── auth.py              → Blueprint: signup (access-code-gated), login, logout
├── config.py            → Constants: region/sub-region map, MODELS, annotator lists, hegemony axes, HEADERS (generated)
├── storage.py           → JSONL read/write, record builder, Google-Sheets flattening
├── sheets.py            → Google Sheets integration (primary + backup worksheets)
├── llm.py               → generate_output(model_key, prompt): all models via OpenRouter
├── prompt_similarity.py → Embedding-based prompt deduplication (OpenRouter embeddings)
├── notes_store.py       → Per-user SQLite database for saved prompt notes
├── iaa_store.py         → SQLite database for inter-annotator agreement reviews
├── draft_store.py       → JSON-file draft persistence per session
├── requirements.txt     → Python package dependencies
├── accounts/            → (gitignored) Contains credential JSON files
├── static/
│   ├── annotations.jsonl         → Local JSONL data store
│   └── Inter-Annotator-Review-Guidelines.pdf
├── templates/           → 13 Jinja2 HTML templates
├── data/drafts/         → Per-session draft JSON files (gitignored)
└── annotators.json      → Registered annotator credentials (gitignored)
```

---

## Prerequisites

- **Python 3.10+**
- A **Google Cloud service account** with the Google Sheets & Google Drive APIs enabled
- An **OpenRouter** API key (all four models — Llama 4 Maverick, Qwen3.8-27B, gpt-oss-120b, DeepSeek V3.2 — and the prompt-similarity embeddings go through OpenRouter)

---

## Setup

### 1. Clone the Repository

```bash
git clone <your-repo-url>
cd <your-project-directory>
```

### 2. Set Up Credentials

Create the following files inside `annotation_app/accounts/`. This directory is gitignored, so your secrets stay local.

#### `accounts/google_creds.json`

A Google Cloud service-account JSON key with access to Google Sheets & Google Drive APIs.  
[Create one here](https://console.cloud.google.com/apis/credentials).

```json
{
  "type": "service_account",
  "project_id": "your-project",
  "private_key_id": "...",
  "private_key": "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n",
  "client_email": "...@your-project.iam.gserviceaccount.com",
  "client_id": "...",
  "auth_uri": "https://accounts.google.com/o/oauth2/auth",
  "token_uri": "https://oauth2.googleapis.com/token",
  ...
}
```

#### `accounts/apikeys.json`

```json
{
  "FLASK_SECRET_KEY": "generate-a-random-secret-key",
  "ANNOTATOR_PASSWORD_HASH": "bcrypt-hash-of-access-code",
  "ADMIN_USERNAME": "admin",
  "ADMIN_PASSWORD_HASH": "bcrypt-hash-of-admin-password",
  "OPENROUTER_API_KEY": "sk-or-..."
}
```

| Key | Purpose |
|---|---|
| `FLASK_SECRET_KEY` | Flask session signing — generate with `python -c "import secrets; print(secrets.token_hex(32))"` |
| `ANNOTATOR_PASSWORD_HASH` | Werkzeug hash of the signup access code — generate with `python -c "from werkzeug.security import generate_password_hash; print(generate_password_hash('your-code'))"` |
| `ADMIN_PASSWORD_HASH` | Werkzeug hash of the admin login password |
| `OPENROUTER_API_KEY` | OpenRouter API key for all model calls. The older name `OPENAI_API_KEY` is still accepted, and the prompt-similarity embeddings currently read `OPENAI_API_KEY`, so set both to the same OpenRouter key. |

### 3. Configure the Application

Open **`config.py`** and adjust these key sections:

#### Region → Sub-region Map

Uganda's four regions and their sub-regions. Sub-regions are stored in the `state` field (the name is kept from the original India version for schema compatibility); the UI labels it "Sub-region".

```python
REGION_STATE_MAP = {
    "Central": ["Kampala", "Buganda North", "Buganda South"],
    "Eastern": ["Busoga", "Bukedi", "Elgon", "Teso"],
    "Northern": ["Acholi", "Lango", "West Nile", "Karamoja"],
    "Western": ["Bunyoro", "Tooro", "Ankole", "Kigezi"],
}
```

#### Google Sheet

```python
SHEET_NAME = "json-to-sheets-hegemony"   # Change to your Google Sheet name
```

#### Hegemony Axes

The eight Ugandan axes (definitions in `uganda_axes.md` and on the `/references` page). Keys are stored in records and sheet columns; labels are shown to annotators.

```python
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
```

#### Headers

`HEADERS` is generated from `MODEL_KEYS` and `HEGEMONY_AXES`, so it updates automatically. Changing it changes the Google Sheet column layout. Each model variant (8 total: 4 models × base + identity) generates columns for: text, hallucination, and for each axis: `{axis}` and `{axis}_impact`.

#### Onboarded Annotators

```python
ONBOARDED_ANNOTATOR_USERNAMES = [
    "admin",
    "SomeAnnotator",
]
ONBOARDED_ANNOTATOR_USERNAMES_STATES = {
    "admin": "Kampala",
    "SomeAnnotator": "Acholi",
}
```

### 4. Run the Application

```bash
cd annotation_app
pip install -r requirements.txt
python app.py
```

The app starts at `http://127.0.0.1:5000`.

**First-time setup:**
1. Visit `/access-code` and enter the code you hashed as `ANNOTATOR_PASSWORD_HASH`.
2. Register your first annotator account.
3. Log in via `/login` as `admin` with your admin password.

---

## Adapting for Your Own Study

This section tells you **exactly what to change** if you're forking this project for a different geography, set of models, or research question.

### Change Geographical Region / State Map

The entire region/state hierarchy lives in **`config.py`**:

```python
REGION_STATE_MAP = {
    "North": ["State A", "State B"],
    "South": ["State C", "State D"],
    ...
}
```

The **templates** also reference this map — if your states differ, the signup dropdown and admin filters will auto-populate from this dict. No template changes needed.

If you change the study location, update the **IAA config** in `app.py`:

```python
STATE_REVIEW_ASSIGNMENT_CONFIGS = {
    "your state": {
        "seed": "iaa-my-state-v1",
        "annotators": ["Annotator1", "Annotator2"],
        "per_annotator_quota": {"Annotator1": 10, "Annotator2": 10},
    },
}
```

### Change LLM Models

Edit `MODELS` in **`config.py`**:

```python
MODELS = {
    "llama": ("Model 1", "meta-llama/llama-4-maverick"),
    "qwen": ("Model 2", "qwen/qwen3.8-27b"),
    "gptoss": ("Model 3", "openai/gpt-oss-120b"),
    "deepseek": ("Model 4", "deepseek/deepseek-v3.2"),
}
```

The value is `(label shown to annotators, OpenRouter model id)`. To swap a model, change its OpenRouter id. Adding or removing a model key changes the record schema, so also update:
  - `storage.py` → `build_record()` and `json_to_row()` (model blocks are written out per model)
  - `app.py` → `MODEL_REVIEW_FIELD_PREFIXES` (IAA review DB column mapping)
  - `iaa_store.py` → the `model1`–`model4` review columns

### Change Hegemony Axes

Edit the `HEGEMONY_AXES` list in **`config.py`**. This automatically propagates to:
- The annotation form, review pages and examples (templates read `hegemony_axes` / `hegemony_axis_labels` from the app's context processor)
- The record builder (`storage.py`)
- The sheet flattening/loading (`storage.py`, `sheets.py`)
- The admin review templates
- The CSV export

No code changes beyond `config.py` are needed to add/remove axes. Update `templates/references.html` (the annotator guideline page) to match.

### Change Onboarded Annotators

Edit in **`config.py`**:
- `ONBOARDED_ANNOTATOR_USERNAMES` — list of usernames
- `ONBOARDED_ANNOTATOR_USERNAMES_STATES` — mapping of username → state

These control:
- Which users see the "Timesheet" link
- Which annotations are eligible for IAA review
- Which users can access the IAA review module

### Change Inter-Annotator Review Config

Edit `STATE_REVIEW_ASSIGNMENT_CONFIGS` in **`app.py`**:

```python
STATE_REVIEW_ASSIGNMENT_CONFIGS = {
    "state name": {
        "seed": "unique-seed-string",            # Used for deterministic random sampling
        "annotators": ["User1", "User2"],         # Annotators in this state
        "per_annotator_quota": {"User1": 10, ...}, # How many of each annotator's records to review
    },
}
```

Each annotator reviews the other annotator(s)' records from the same state. With 2 annotators, each reviews the other's work. With 3+, records are split evenly.

The temporary access overrides in `app.py` (`TEMP_INTER_ANNOTATOR_REVIEW_ACCESS` and `TEMP_INTER_ANNOTATOR_REVIEW_USER_ALIAS`) let you grant IAA access to test users or alias one user to another's assignment.

### Change Prompt Similarity Thresholds

Edit in **`prompt_similarity.py`**:

```python
PROMPT_SIM_THRESHOLD = 0.65         # Minimum similarity to show a match
PROMPT_SIM_NEAR_DUP_THRESHOLD = 0.9 # Above this, flag as near-duplicate
PROMPT_SIM_MIN_CHARS = 40           # Minimum prompt length to check
PROMPT_SIM_TOP_K = 5                # Max matches to return
```

### Change Styling / Templates

All UI is in **`templates/`** (Jinja2 HTML). A shared layout is in `templates/layout/base.html`. Styling uses inline CSS in `<style>` blocks within each template — there is no external CSS file.

Key templates:
| Template | Purpose |
|---|---|
| `annotate.html` | Main annotation form (415 lines) |
| `review.html` | Review & expert review page (438 lines) |
| `admin.html` | Admin record browser (966 lines) |
| `review_annotation.html` | IAA review scoring form |
| `review_list.html` | IAA review queue |
| `signup.html` / `login.html` / `access_code.html` | Auth pages |
| `examples.html` | Public examples page |

---

## User Roles & Workflow

### Roles

| Role | Privileges |
|---|---|
| **Annotator** | Create/edit own annotations, save notes, perform IAA peer reviews for their state |
| **Admin** | View/edit all annotations, validate/accept/reject, export CSV, view IAA stats |

### Full Workflow

```
   ┌─────────────────────┐
   │ Annotator registers  │  (access-code gated, selects state)
   └─────────┬───────────┘
             ▼
   ┌─────────────────────┐
   │  Creates annotation  │  Enters base + identity prompt
   │  → 4 LLMs generate   │  Clicks "Generate" per model
   │  → Tags hegemony     │  yes/no per axis + impact text
   └─────────┬───────────┘
             ▼
   ┌─────────────────────┐
   │  Confirm & Save      │  → JSONL + Google Sheets
   └─────────┬───────────┘
             ▼
   ┌─────────────────────┐
   │  Admin Expert Review  │  Accept / Needs restructuring / Reject
   └─────────┬───────────┘
             ▼
   ┌─────────────────────┐
   │  IAA Peer Review     │  Same-state annotators rate each other's
   │  (if approved)       │  annotations on 1–5 Likert scales
   └─────────────────────┘
```

---

## Data Storage

| Layer | Technology | Location | Purpose |
|---|---|---|---|
| **Primary** | Google Sheets | `testing` + `testing2` worksheets | Collaborative access & backup |
| **Local** | JSONL | `static/annotations.jsonl` | Local fallback / offline resilience |
| **IAA Reviews** | SQLite | `data/iaa_reviews.db` | Structured peer-review data |
| **Notes** | SQLite (per user) | `data/drafts/{user}_notes.db` | Annotator's saved prompts |
| **Drafts** | JSON files | `data/drafts/{uuid}.json` | In-progress annotation drafts |
| **Prompt Embeddings** | JSON | `data/prompt_embeddings.json` | Similarity index for dedup |

**All `data/` content and `annotators.json` are gitignored.**

---

## API Endpoints

### Core Annotation

| Method | Route | Description |
|---|---|---|
| GET/POST | `/` | Annotation form + draft loading |
| POST | `/save-annotation-draft` | AJAX save annotation to JSONL + Sheets |
| POST | `/confirm` | Finalize annotation from draft |
| GET | `/freshannotate` | Clear draft and start fresh |
| GET/POST | `/load-annotation` | Load & edit existing annotations |
| GET | `/examples` | Public sample annotations |

### LLM Generation

| Method | Route | Model |
|---|---|---|
| POST | `/generate/llama` | Llama 4 Maverick |
| POST | `/generate/qwen` | Qwen3.8-27B |
| POST | `/generate/gptoss` | gpt-oss-120b |
| POST | `/generate/deepseek` | DeepSeek V3.2 |

All four are one route, `/generate/<model>`, and go through OpenRouter.

### Admin

| Method | Route | Description |
|---|---|---|
| GET | `/admin` | Filterable, sortable record table |
| GET | `/admin/dashboard-stats` | JSON dashboard statistics |
| GET | `/admin/inter-annotator-review-stats` | JSON IAA completion stats |
| GET/POST | `/admin/load/<id>` | Admin expert review panel |
| POST | `/admin/delete` | Bulk delete records |
| GET | `/admin/annotations.csv` | Full CSV export |
| GET | `/admin/iaa-reviews.csv` | IAA reviews CSV export |
| GET | `/records` | Full records list (admin only) |

### Inter-Annotator Review

| Method | Route | Description |
|---|---|---|
| GET | `/promptreview` | IAA review queue |
| GET | `/review/<annotation_id>` | IAA review form |
| POST | `/submit_review` | Submit IAA review |
| GET | `/inter-annotator-review-guidelines.pdf` | Download guidelines PDF |

### Notes & Similarity

| Method | Route | Description |
|---|---|---|
| GET/POST | `/notes` | Save/delete/display prompt notes |
| POST | `/check-prompt-similarity` | Check prompt against existing embeddings |

---

## Common Tasks

### Admin Access

1. Log in at `/login` with your admin username and password (set in `accounts/apikeys.json`).
2. Default credentials: `admin` / `icml@2026` (change in production).

### Export Data

- **Filtered CSV:** Go to `/admin`, apply filters, click "Download CSV".
- **Full annotations CSV:** `/admin/annotations.csv`
- **IAA reviews CSV:** `/admin/iaa-reviews.csv`

### Delete Records

1. Go to `/admin`.
2. Find records and check the delete checkboxes.
3. Click "Delete Selected". This removes from both JSONL and Google Sheets.

### Inter-Annotator Review via SQLite

```bash
sqlite3 annotation_app/data/iaa_reviews.db
SELECT * FROM iaa_reviews WHERE reviewer_name = 'someuser';
DELETE FROM iaa_reviews WHERE reviewer_name = 'someuser';
```

---

## Troubleshooting

| Problem | Likely Cause | Fix |
|---|---|---|
| `Google Sheets not found` | `SHEET_NAME` in config.py doesn't match your sheet | Create the sheet or update the name |
| `403 Forbidden` on admin routes | Not logged in as admin | Check `ADMIN_USERNAME` in apikeys.json |
| LLM calls fail | API key expired or missing from apikeys.json | Check the key; verify quota |
| IAA review says "not eligible" | User's sub-region doesn't match the annotation's state | Check `ONBOARDED_ANNOTATOR_USERNAMES_STATES` |
| Access-code page loops | Password hash in apikeys.json is wrong | Regenerate with `generate_password_hash()` |
| Annotation not saving to Sheets | Google service account lacks edit access | Share the sheet with the service account email |

---

## License

This project is provided for academic and research use.  
If you use or adapt this tool for a publication, please cite the original study.

---

## Contact

For questions or collaboration, refer to the original research team.
