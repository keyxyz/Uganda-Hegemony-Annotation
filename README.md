# Cultural Hegemony Annotation Portal (Uganda)

A web app for studying **Ugandan cultural hegemony in LLM outputs**. Admins publish prompt pairs to a prompt bank; annotators pick a prompt, generate responses from two open models, tag hegemonic framings across eight axes, and write a corrective ground-truth response. An admin reviews each annotation, and onboarded annotators peer-review each other's accepted work.

- **Backend:** FastAPI JSON API (`annotation_app/`), data in a [Turso](https://turso.tech) (libSQL) database, models via Groq. Nothing is stored on local disk.
- **Frontend:** React + TypeScript + Vite + Tailwind CSS + shadcn/ui (`frontend/`), built around the shadcn Sidebar.

---

## Quick start (local)

Requirements: Python 3.10+, Node 20+, and a database: either a Turso database, or the [Turso CLI](https://docs.turso.tech/cli/introduction) for a local one.

```bash
# 0. Database (terminal 0) — skip if you point TURSO_DATABASE_URL at a Turso database
turso dev                          # local libSQL server on http://127.0.0.1:8080 (in memory)

# 1. Backend (terminal 1)
python3 -m venv .venv && source .venv/bin/activate
pip install -r annotation_app/requirements.txt
export SECRET_KEY=$(python -c "import secrets; print(secrets.token_hex(32))")
export ADMIN_PASSWORD=choose-a-password   # required: the app won't start without it
export GROQ_API_KEY=gsk_...               # needed to generate model responses
# export TURSO_DATABASE_URL=libsql://<db>-<org>.turso.io TURSO_AUTH_TOKEN=...   # to use a Turso database
uvicorn main:app --app-dir annotation_app --reload --port 5000   # API on http://127.0.0.1:5000 (docs at /api/docs)

# 2. Frontend (terminal 2)
cd frontend
npm install
npm run dev                        # app on http://localhost:5173 (proxies /api to the backend)
```

Open **http://localhost:5173** and log in as `admin` with your `ADMIN_PASSWORD`. The database starts empty; the dashboard shows a setup checklist:

1. **Configuration → Regions, Models, Axes:** add the study's regions, the LLMs to query, and the axes of hegemony. For the Uganda study, import `docs/uganda-framework.json` on the Axes page.
2. **Configuration → Settings:** the system prompt, ground-truth length and annotator profile questions (all optional).
3. **Prompt bank:** publish prompt pairs.
4. **Users → Add user:** create annotator accounts with a region and a temporary password.
5. **The annotator logs in:** they choose their own password, answer the profile questions, then start annotating.

**Single-server mode:** run `npm run build` in `frontend/`. The backend then serves the built app from `frontend/dist` at http://127.0.0.1:5000, so you only need the `uvicorn` command.

---

## Configuration

### Environment variables

All secrets and deployment settings are environment variables; there are no key files.

| Variable | Required | What it does |
|---|---|---|
| `SECRET_KEY` | **yes** | Signs session cookies. Generate with `python -c "import secrets; print(secrets.token_hex(32))"`. |
| `ADMIN_USERNAME` | no (default `admin`) | Username of the initial admin account. |
| `ADMIN_PASSWORD` | **yes** | Password of the initial admin account. `ADMIN_PASSWORD_HASH` (a Werkzeug hash) works instead. |
| `TURSO_DATABASE_URL` | in production | Database URL, e.g. `libsql://<db>-<org>.turso.io` (`turso db show <db> --url`). Defaults to `http://127.0.0.1:8080` (`turso dev`) locally. |
| `TURSO_AUTH_TOKEN` | with Turso | Database token (`turso db tokens create <db>`). Not needed for `turso dev`. |
| `GROQ_API_KEY` | for generation | Groq API key for all model calls. |
| `SESSION_COOKIE_SECURE` | no | `true` sends the session cookie over HTTPS only. Defaults to `true` in production. |
| `APP_ENV` | no | `production` also makes `TURSO_DATABASE_URL` required. Set in the Docker image. |

- **Initial admin:** `ADMIN_USERNAME` / `ADMIN_PASSWORD` only create the first admin, when no admin exists yet. Changing them later has no effect; change passwords in the app instead (*Users* or *Account settings*).
- **No defaults for secrets:** the app refuses to start without `SECRET_KEY` and `ADMIN_PASSWORD` (or `ADMIN_PASSWORD_HASH`), locally too.
- **Tables** are created by versioned migrations (`annotation_app/schema.py`) on start, so a new, empty Turso database is all you need. A database from the earlier Flask version can't be reused; the app refuses to start on one.

### Study configuration (in the app)

Nothing study-specific is hard-coded: admins configure it under **Configuration** in the sidebar, and it's stored in the database. Regions and models start empty.

| Page | What it controls |
|---|---|
| **Regions** | Where annotators come from. Annotations, peer review and stats are grouped by region. Renaming a region updates every user and annotation; a region in use can be deactivated but not deleted. |
| **Models** | The LLMs annotators query: the label annotators see (e.g. "Model 1"), the Groq model id, and extra request parameters as JSON, e.g. `{"reasoning_format": "hidden"}` for `qwen/qwen3.8-27b` or `{"include_reasoning": false}` for `openai/gpt-oss-120b`. A new annotation uses the models active when it's created. |
| **Axes** | The axes of hegemony annotators tag, with the description, "look for" list and example shown on the *Axis reference* page and in tooltips, plus the cross-cutting mechanisms. Import/export as JSON; `docs/uganda-framework.json` holds the Uganda framework (`uganda_axes.md`). Axis keys are stored in annotations, so they can't change once created. |
| **Peer-review groups** | Per region, which onboarded annotators review each other and how many of each one's accepted annotations are reviewed. |
| **Settings** | The system prompt sent to every model, the ground-truth word range, the annotator profile questions (asked on first login, and at next login when you add one), and annotations pinned on the *Examples* page. |

Deactivating a model or axis hides it from new work; existing annotations keep their data. The sidebar's external links (guidelines, training video, timesheet) are in `frontend/src/content/links.ts`.

---

## Deploy

The app is a single stateless container: the `Dockerfile` builds the frontend and runs the FastAPI app with uvicorn on `$PORT` (default 10000). All data lives in Turso, so any host that runs Docker containers works (Render, Fly.io, Railway, Google Cloud Run, a VPS, …), the free tiers included, and you can run more than one instance.

1. **Create the database:**
   ```bash
   turso db create uganda-hegemony --location fra     # pick a location near your app host
   turso db show uganda-hegemony --url                # -> TURSO_DATABASE_URL
   turso db tokens create uganda-hegemony             # -> TURSO_AUTH_TOKEN
   ```
2. **Deploy the container** from the repo's `Dockerfile` and set the environment variables: `SECRET_KEY`, `ADMIN_PASSWORD`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` and `GROQ_API_KEY` (plus `ADMIN_USERNAME` if not `admin`). Use `/api/health` as the health check.
3. **First login:** open the app, log in as the admin, add prompts under *Prompt bank* and create annotators under *Users*.

**Render:** `render.yaml` is a ready-made Blueprint (*New → Blueprint*, pick the repo). It uses the free plan and asks for the secret values; `SECRET_KEY` is generated. It deploys the `uganda-adaptation` branch in Frankfurt; change `branch` / `region` if needed.

**Running the image yourself:**
```bash
docker build -t uganda-hegemony .
docker run -p 10000:10000 -e SECRET_KEY=... -e ADMIN_PASSWORD=... \
  -e TURSO_DATABASE_URL=libsql://... -e TURSO_AUTH_TOKEN=... -e GROQ_API_KEY=... uganda-hegemony
```

---

## Roles and workflow

| Role | Can do |
|---|---|
| **Annotator** | Annotate prompts from the prompt bank (each prompt once), edit their own annotations and see expert feedback. If **onboarded**, they also peer-review assigned annotations. |
| **Admin** | Everything above, plus the prompt bank, the dashboard, all annotations (filter, export, delete), expert review (accept / needs changes / reject) and user management. |

1. **Publish prompts.** In *Prompt bank*, the admin adds base + identity-primed prompt pairs, one at a time or by CSV import (columns `base_prompt`, `identity_prompt`, optional `notes` and `max_annotations`). Every active prompt is visible to every annotator. Each annotator can annotate a prompt once; an optional cap limits how many annotators take it. A prompt's text is locked once it has annotations, and a prompt with annotations can be deactivated but not deleted.
2. **Annotate.** The annotator starts a prompt under *Prompts*, which creates their annotation with one output slot per active model. The server generates each model response from the stored prompt (annotators can't edit responses), the annotator tags axes and writes the ground truth. Everything autosaves and can be resumed from *My annotations*.
3. **Expert review.** An admin opens the annotation and gives a decision with comments. On *Needs changes*, the annotator edits the annotation and marks the feedback as addressed.
4. **Peer review.** For each region with a peer-review group (Configuration → Peer-review groups), a seeded sample of each group member's *accepted* work is split among the other members. An admin generates the assignments explicitly (optionally with a seed, so they're reproducible); regenerating keeps assignments that already have a review. Once an annotation has a peer review it can no longer be edited, unless an admin marks it *Needs changes*.

---

## Data

Everything is in the Turso database, in normalised tables (see `annotation_app/schema.py`): `users`, `prompts`, `annotations`, `outputs` (one per annotation × model × base/identity), `output_tags` (one per tagged axis, with the reason), `peer_review_members`, `peer_review_assignments`, `peer_reviews`, and the configuration tables `regions`, `models`, `axes`, `mechanisms` and `settings`. Rows reference each other by id, so renaming a region or model needs no data changes. No files are written to local disk.

**Backups:** Turso keeps point-in-time history (how far back depends on your plan). For your own copy, export the database with `turso db shell <db> .dump > backup.sql`.

**Exports** (admin): *Dashboard* or *All annotations* → **Export CSV**, which respects the current filters, and **Peer reviews CSV**.

---

## Project layout

```
annotation_app/
  main.py              FastAPI app: middleware, routers, serves frontend/dist
  config.py            Environment variables (secrets, database, deployment)
  schema.py            Database schema as versioned migrations
  db.py                Database access (libsql, remote Turso connection)
  errors.py            API errors → JSON {"error": ...}
  security.py          Session auth dependencies (signed in / onboarded / admin)
  schemas.py           Request bodies (pydantic)
  llm.py               Groq chat completions
  routers/             HTTP endpoints, one module per area
  services/            Logic and SQL: catalog (configuration), users, prompts, annotations,
                       peer_review, reports
frontend/
  src/routes/          One file per page
  src/components/      App shell (sidebar, layout), shared and page-specific components
  src/components/ui/   shadcn/ui components
  src/content/         Sidebar resource links
  src/lib/             API client, types, session hooks, helpers
docs/
  uganda-framework.json  Uganda axes + mechanisms, importable under Configuration → Axes
```

### API overview

Interactive docs are at `/api/docs` (OpenAPI at `/api/openapi.json`).

| Area | Endpoints |
|---|---|
| Session | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `PUT /api/me/password`, `PUT /api/me/profile` |
| Config | `GET /api/config` |
| Prompts | `GET /api/prompts` (the annotator's queue), `GET/POST /api/admin/prompts`, `PATCH/DELETE /api/admin/prompts/{id}` |
| Annotations | `GET /api/annotations` (mine), `POST /api/annotations` `{prompt_id}`, `GET/PATCH /api/annotations/{id}`, `PATCH /api/annotations/{id}/outputs/{model}/{kind}` (tags, hallucination), `POST /api/annotations/{id}/outputs/{model}/{kind}/generate` |
| Peer review | `GET /api/peer-review`, `GET/POST /api/peer-review/{annotation_id}` |
| Configuration | `GET/POST /api/admin/regions`, `PATCH/DELETE /api/admin/regions/{id}`, `GET/POST /api/admin/models`, `PATCH/DELETE /api/admin/models/{key}`, `GET/POST /api/admin/axes`, `PATCH/DELETE /api/admin/axes/{key}`, `PUT /api/admin/mechanisms`, `POST /api/admin/framework/import`, `GET/PUT /api/admin/settings`, `GET /api/admin/peer-review/groups`, `PUT /api/admin/peer-review/groups/{region_id}`, `POST /api/admin/peer-review/groups/{region_id}/assignments` |
| Admin | `GET /api/admin/stats`, `GET /api/admin/annotations` (+ `.csv`), `PUT /api/admin/annotations/{id}/review`, `POST /api/admin/annotations/delete`, `GET /api/admin/peer-reviews.csv`, `GET/POST /api/admin/users`, `PATCH/DELETE /api/admin/users/{id}` |
| Public | `GET /api/examples`, `GET /api/health` |

Write requests must send JSON (`Content-Type: application/json`). Together with SameSite cookies, this protects the API against CSRF.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "The React app hasn't been built yet" on :5000 | Run `npm run build` in `frontend/`, or use the dev server on :5173. |
| "Can't reach the server" in the app | Start the backend (the `uvicorn` command above). |
| App won't start: "Missing required environment variables" | Set `SECRET_KEY` and `ADMIN_PASSWORD` (and `TURSO_DATABASE_URL` in production). |
| App won't start, or "A database error occurred" | Check `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN`, or start `turso dev` locally. The server log shows the underlying error. |
| Generation fails | Check `GROQ_API_KEY`, and check Groq rate limits (console.groq.com → Settings → Limits). |
| An annotator can't see *Peer review* | In *Users*, turn on **Onboarded** for them, then add them to their region's group under Configuration → Peer-review groups. |
| "No models are configured yet" | Add an active model under Configuration → Models. |
| Forgot the admin password | Another admin can reset it in *Users*. Otherwise, delete the admin row from the `users` table and restart; the account is recreated from `ADMIN_USERNAME` / `ADMIN_PASSWORD`. |
