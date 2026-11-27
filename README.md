# Cultural Hegemony Annotation Portal (Uganda)

A web app for studying **Ugandan cultural hegemony in LLM outputs**. Admins publish prompt pairs to a prompt bank; annotators pick a prompt, generate responses from two open models, tag hegemonic framings across eight axes, and write a corrective ground-truth response. An admin reviews each annotation, and onboarded annotators peer-review each other's accepted work.

- **Backend:** Flask JSON API (`annotation_app/`), SQLite storage, models via Groq.
- **Frontend:** React + TypeScript + Vite + Tailwind CSS + shadcn/ui (`frontend/`), built around the shadcn Sidebar.

---

## Quick start (local)

Requirements: Python 3.10+, Node 20+.

```bash
# 1. Backend (terminal 1)
cd annotation_app
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export GROQ_API_KEY=gsk_...        # needed to generate model responses
python app.py                      # API on http://127.0.0.1:5000

# 2. Frontend (terminal 2)
cd frontend
npm install
npm run dev                        # app on http://localhost:5173 (proxies /api to Flask)
```

Open **http://localhost:5173** and log in as `admin` / `admin`. Then:

1. **Admin → Users → Add user:** create an annotator account with a region and a temporary password, and hand the credentials to the annotator.
2. **The annotator logs in:** they choose their own password and fill in their profile (demographics), then start annotating.

**Single-server mode:** run `npm run build` in `frontend/`. Flask then serves the built app from `frontend/dist` at http://127.0.0.1:5000, so you only need `python app.py`.

---

## Configuration

### Environment variables

All secrets and deployment settings are environment variables; there are no key files.

| Variable | Required | What it does |
|---|---|---|
| `FLASK_SECRET_KEY` | in production | Signs session cookies. Generate with `python -c "import secrets; print(secrets.token_hex(32))"`. |
| `ADMIN_USERNAME` | no (default `admin`) | Username of the initial admin account. |
| `ADMIN_PASSWORD` | in production | Password of the initial admin account. `ADMIN_PASSWORD_HASH` (a Werkzeug hash) works instead. |
| `GROQ_API_KEY` | for generation | Groq API key for all model calls. |
| `DATA_DIR` | no (default `annotation_app/data`) | Folder for the SQLite databases and peer-review assignments. On Render, the persistent disk. |
| `ANNOTATIONS_DB_PATH`, `IAA_DB_PATH` | no | Override the individual database files. |
| `SESSION_COOKIE_SECURE` | no | `true` sends the session cookie over HTTPS only. Defaults to `true` in production. |
| `APP_ENV` | no | `production` makes the app refuse to start without the required variables. Set automatically on Render and in the Docker image. |

- **Initial admin:** `ADMIN_USERNAME` / `ADMIN_PASSWORD` only create the first admin, when no admin exists yet. Changing them later has no effect; change passwords in the app instead (*Users* or *Account settings*).
- **Locally**, nothing is required: without these variables the app uses a development secret and the login `admin` / `admin`, and prints a warning.

### `annotation_app/config.py`

| Setting | What it controls |
|---|---|
| `REGIONS` | The four regions (Central, Eastern, Northern, Western). Every annotator belongs to one. |
| `HEGEMONY_AXIS_LABELS` | The eight axes. The keys are stored in records, so don't rename them once annotation has started. The full descriptions on the *Axis reference* page live in `frontend/src/content/references.ts`, so keep both in sync with `uganda_axes.md`. |
| `MODELS` | Model key → (label shown to annotators, Groq model id). Annotators only see "Model 1/2". Reasoning settings per model are in `llm.py`. |
| `MODEL_REVIEW_PREFIXES` | Peer-review DB column prefix per model. Add one if you add a model. |
| `PROFILE_FIELDS` | Demographic questions asked on first login. |
| `RESOURCE_LINKS` | External links in the sidebar (guidelines, training video, timesheet). |
| `PEER_REVIEW_ASSIGNMENT_CONFIGS` | Peer-review groups per region: which annotators review each other and how many annotations each contributes (see below). |
| `EXAMPLE_ANNOTATION_IDS` | Pin specific annotations on the *Examples* page. |

---

## Deploy to Render

The repo includes a `Dockerfile` (builds the frontend, then runs Flask with gunicorn) and a `render.yaml` Blueprint.

1. Push the repo to GitHub or GitLab.
2. In Render: **New → Blueprint**, pick the repo. Render reads `render.yaml` and creates one web service with:
   - a **1 GB persistent disk** at `/var/data` (`DATA_DIR`), so the SQLite data survives deploys and restarts;
   - a generated `FLASK_SECRET_KEY`, and `ADMIN_USERNAME=admin`.
3. When asked, enter **`ADMIN_PASSWORD`** and **`GROQ_API_KEY`**.
4. After the first deploy, open the service URL, log in as `admin`, add prompts under *Prompt bank* and create annotators under *Users*.

Notes:

- **A paid instance is required.** Render only attaches persistent disks to paid instances (the Blueprint uses `starter`). On the free plan the filesystem is wiped on every deploy and restart, which would delete all annotations and accounts.
- **Branch and region:** the Blueprint deploys the `uganda-adaptation` branch in Frankfurt; change `branch` / `region` in `render.yaml` if needed.
- **One instance only:** SQLite lives on the disk of a single instance, so don't scale the service beyond one instance.
- **Backups:** in the service's *Shell* tab, run `sqlite3 /var/data/annotations.db ".backup /var/data/annotations-backup.db"` (and the same for `iaa_reviews.db`), or rely on Render's disk snapshots.
- **Without the Blueprint:** create a *Web Service* with runtime **Docker**, add a disk mounted at `/var/data`, set the environment variables above (`DATA_DIR=/var/data`), and set the health check path to `/api/health`.

---

## Roles and workflow

| Role | Can do |
|---|---|
| **Annotator** | Annotate prompts from the prompt bank (each prompt once), edit their own annotations and see expert feedback. If **onboarded**, they also peer-review assigned annotations. |
| **Admin** | Everything above, plus the prompt bank, the dashboard, all annotations (filter, export, delete), expert review (accept / needs changes / reject) and user management. |

1. **Publish prompts.** In *Prompt bank*, the admin adds base + identity-primed prompt pairs, one at a time or by CSV import (columns `base_prompt`, `identity_prompt`, optional `notes` and `max_annotations`). Every active prompt is visible to every annotator. Each annotator can annotate a prompt once; an optional cap limits how many annotators take it. A prompt's text is locked once it has annotations, and a prompt with annotations can be deactivated but not deleted.
2. **Annotate.** The annotator picks a prompt under *Prompts*. The prompt pair is read-only; the steps are each model, then Ground truth, then Review. Annotations autosave and can be resumed from *My annotations*.
3. **Expert review.** An admin opens the annotation and gives a decision with comments. On *Needs changes*, the annotator edits the annotation and marks the feedback as addressed.
4. **Peer review.** For each region listed in `PEER_REVIEW_ASSIGNMENT_CONFIGS`, a seeded sample of each listed annotator's *accepted* work is split among the other listed annotators. Assignments are saved to `$DATA_DIR/peer_review_assignments.json`, so they stay stable. Once an annotation has a peer review it can no longer be edited, unless an admin marks it *Needs changes*.

```python
PEER_REVIEW_ASSIGNMENT_CONFIGS = {
    "northern": {
        "seed": "iaa-northern-v1",
        "annotators": ["amoit", "okello"],
        "per_annotator_quota": {"amoit": 15, "okello": 15},
    },
}
```

---

## Data

| What | Where |
|---|---|
| Annotations, users, prompt bank | `$DATA_DIR/annotations.db` |
| Peer reviews | `$DATA_DIR/iaa_reviews.db` |
| Peer-review assignments | `$DATA_DIR/peer_review_assignments.json` |

`DATA_DIR` defaults to `annotation_app/data/`, which is gitignored. To back up a running app safely, use `sqlite3 $DATA_DIR/annotations.db ".backup annotations-backup.db"` (same for `iaa_reviews.db`).

**Exports** (admin): *Dashboard* or *All annotations* → **Export CSV**, which respects the current filters, and **Peer reviews CSV**.

**Older accounts:** on first start, accounts from the old self-signup `annotators.json` are imported into the database, and the file is renamed to `annotators.json.imported`.

---

## Project layout

```
annotation_app/
  app.py               Flask JSON API (/api/...) + serves frontend/dist
  config.py            Regions, axes, models, profile fields, links, peer-review groups
  users_store.py       Accounts (admin-created), login, profiles
  annotation_db.py     Annotation records (SQLite, one JSON document per row)
  storage.py           Record normalisation + CSV flattening
  peer_review.py       Peer-review access, assignment sampling, answer validation
  iaa_store.py         Peer-review storage
  prompts_store.py     Prompt bank (admin-written prompt pairs)
  llm.py               Groq chat completions
frontend/
  src/routes/          One file per page
  src/components/      App shell (sidebar, layout), shared and page-specific components
  src/components/ui/   shadcn/ui components
  src/content/         Axis reference text
  src/lib/             API client, types, session hooks, helpers
```

### API overview

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `PUT /api/me/password`, `PUT /api/me/profile` |
| Config | `GET /api/config` |
| Annotations | `GET /api/annotations`, `POST /api/annotations` (`{prompt_id, ...}`), `GET/PUT /api/annotations/<id>`, `POST /api/generate/<model>`, `GET /api/examples` |
| Prompts | `GET /api/prompts`, `GET /api/prompts/<id>`, `GET/POST /api/admin/prompts`, `PATCH/DELETE /api/admin/prompts/<id>` |
| Peer review | `GET /api/peer-review`, `GET/POST /api/peer-review/<id>` |
| Admin | `GET /api/admin/stats`, `GET /api/admin/annotations` (+ `.csv`), `PUT /api/admin/annotations/<id>/review`, `POST /api/admin/annotations/delete`, `GET /api/admin/peer-reviews.csv`, `GET/POST /api/admin/users`, `PATCH/DELETE /api/admin/users/<username>` |

Write requests must send JSON (`Content-Type: application/json`). Together with SameSite cookies, this protects the API against CSRF.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "The React app hasn't been built yet" on :5000 | Run `npm run build` in `frontend/`, or use the dev server on :5173. |
| "Can't reach the server" in the app | Start Flask (`python app.py` in `annotation_app/`). |
| Generation fails | Check `GROQ_API_KEY`, and check Groq rate limits (console.groq.com → Settings → Limits). |
| An annotator can't see *Peer review* | In *Users*, turn on **Onboarded** for them, and add them to the right region in `PEER_REVIEW_ASSIGNMENT_CONFIGS`. |
| Forgot the admin password | Another admin can reset it in *Users*. Otherwise, delete the admin row from the `users` table and restart; the account is recreated from `ADMIN_USERNAME` / `ADMIN_PASSWORD`. |
