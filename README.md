# Cultural Hegemony Annotation Portal (Uganda)

A web app for studying **Ugandan cultural hegemony in LLM outputs**. Admins publish prompt pairs to a prompt bank; annotators pick a prompt, generate responses from two open models, tag hegemonic framings across eight axes, and write a corrective ground-truth response. An admin reviews each annotation, and onboarded annotators peer-review each other's accepted work.

- **Backend:** Flask JSON API (`annotation_app/`), data in a [Turso](https://turso.tech) (libSQL) database, models via Groq. Nothing is stored on local disk.
- **Frontend:** React + TypeScript + Vite + Tailwind CSS + shadcn/ui (`frontend/`), built around the shadcn Sidebar.

---

## Quick start (local)

Requirements: Python 3.10+, Node 20+, and a database: either a Turso database, or the [Turso CLI](https://docs.turso.tech/cli/introduction) for a local one.

```bash
# 0. Database (terminal 0) — skip if you point TURSO_DATABASE_URL at a Turso database
turso dev                          # local libSQL server on http://127.0.0.1:8080 (in memory)

# 1. Backend (terminal 1)
cd annotation_app
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export GROQ_API_KEY=gsk_...        # needed to generate model responses
# export TURSO_DATABASE_URL=libsql://<db>-<org>.turso.io TURSO_AUTH_TOKEN=...   # to use a Turso database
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
| `TURSO_DATABASE_URL` | in production | Database URL, e.g. `libsql://<db>-<org>.turso.io` (`turso db show <db> --url`). Defaults to `http://127.0.0.1:8080` (`turso dev`) locally. |
| `TURSO_AUTH_TOKEN` | with Turso | Database token (`turso db tokens create <db>`). Not needed for `turso dev`. |
| `GROQ_API_KEY` | for generation | Groq API key for all model calls. |
| `SESSION_COOKIE_SECURE` | no | `true` sends the session cookie over HTTPS only. Defaults to `true` in production. |
| `APP_ENV` | no | `production` makes the app refuse to start without the required variables. Set in the Docker image. |

- **Initial admin:** `ADMIN_USERNAME` / `ADMIN_PASSWORD` only create the first admin, when no admin exists yet. Changing them later has no effect; change passwords in the app instead (*Users* or *Account settings*).
- **Locally**, only a database is needed: without the other variables the app uses a development secret and the login `admin` / `admin`, and prints a warning.
- **Tables** are created automatically on first start, so a new, empty Turso database is all you need.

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

## Deploy

The app is a single stateless container: the `Dockerfile` builds the frontend and runs Flask with gunicorn on `$PORT` (default 10000). All data lives in Turso, so any host that runs Docker containers works (Render, Fly.io, Railway, Google Cloud Run, a VPS, …), the free tiers included, and you can run more than one instance.

1. **Create the database:**
   ```bash
   turso db create uganda-hegemony --location fra     # pick a location near your app host
   turso db show uganda-hegemony --url                # -> TURSO_DATABASE_URL
   turso db tokens create uganda-hegemony             # -> TURSO_AUTH_TOKEN
   ```
2. **Deploy the container** from the repo's `Dockerfile` and set the environment variables: `FLASK_SECRET_KEY`, `ADMIN_PASSWORD`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` and `GROQ_API_KEY` (plus `ADMIN_USERNAME` if not `admin`). Use `/api/health` as the health check.
3. **First login:** open the app, log in as the admin, add prompts under *Prompt bank* and create annotators under *Users*.

**Render:** `render.yaml` is a ready-made Blueprint (*New → Blueprint*, pick the repo). It uses the free plan and asks for the secret values; `FLASK_SECRET_KEY` is generated. It deploys the `uganda-adaptation` branch in Frankfurt; change `branch` / `region` if needed.

**Running the image yourself:**
```bash
docker build -t uganda-hegemony .
docker run -p 10000:10000 -e FLASK_SECRET_KEY=... -e ADMIN_PASSWORD=... \
  -e TURSO_DATABASE_URL=libsql://... -e TURSO_AUTH_TOKEN=... -e GROQ_API_KEY=... uganda-hegemony
```

---

## Roles and workflow

| Role | Can do |
|---|---|
| **Annotator** | Annotate prompts from the prompt bank (each prompt once), edit their own annotations and see expert feedback. If **onboarded**, they also peer-review assigned annotations. |
| **Admin** | Everything above, plus the prompt bank, the dashboard, all annotations (filter, export, delete), expert review (accept / needs changes / reject) and user management. |

1. **Publish prompts.** In *Prompt bank*, the admin adds base + identity-primed prompt pairs, one at a time or by CSV import (columns `base_prompt`, `identity_prompt`, optional `notes` and `max_annotations`). Every active prompt is visible to every annotator. Each annotator can annotate a prompt once; an optional cap limits how many annotators take it. A prompt's text is locked once it has annotations, and a prompt with annotations can be deactivated but not deleted.
2. **Annotate.** The annotator picks a prompt under *Prompts*. The prompt pair is read-only; the steps are each model, then Ground truth, then Review. Annotations autosave and can be resumed from *My annotations*.
3. **Expert review.** An admin opens the annotation and gives a decision with comments. On *Needs changes*, the annotator edits the annotation and marks the feedback as addressed.
4. **Peer review.** For each region listed in `PEER_REVIEW_ASSIGNMENT_CONFIGS`, a seeded sample of each listed annotator's *accepted* work is split among the other listed annotators. Assignments are stored in the database the first time they're needed, so they stay stable. Once an annotation has a peer review it can no longer be edited, unless an admin marks it *Needs changes*.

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

Everything is in the Turso database: tables `annotations`, `users`, `prompts`, `iaa_reviews` (peer reviews) and `peer_review_assignments`. No files are written to local disk.

**Backups:** Turso keeps point-in-time history (how far back depends on your plan). For your own copy, export the database with `turso db shell <db> .dump > backup.sql`.

**Exports** (admin): *Dashboard* or *All annotations* → **Export CSV**, which respects the current filters, and **Peer reviews CSV**.

---

## Project layout

```
annotation_app/
  app.py               Flask JSON API (/api/...) + serves frontend/dist
  config.py            Regions, axes, models, profile fields, links, peer-review groups
  users_store.py       Accounts (admin-created), login, profiles
  db.py                Database access (libsql, remote Turso connection)
  annotation_db.py     Annotation records (one JSON document per row)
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
| App won't start, or "A database error occurred" | Check `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN`, or start `turso dev` locally. The server log shows the underlying error. |
| Generation fails | Check `GROQ_API_KEY`, and check Groq rate limits (console.groq.com → Settings → Limits). |
| An annotator can't see *Peer review* | In *Users*, turn on **Onboarded** for them, and add them to the right region in `PEER_REVIEW_ASSIGNMENT_CONFIGS`. |
| Forgot the admin password | Another admin can reset it in *Users*. Otherwise, delete the admin row from the `users` table and restart; the account is recreated from `ADMIN_USERNAME` / `ADMIN_PASSWORD`. |
