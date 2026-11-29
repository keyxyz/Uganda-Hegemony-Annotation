"""
Cultural hegemony annotation portal — JSON API + the built React app.

All data endpoints live under /api. Every other path serves the single-page app
from ../frontend/dist (run `npm run build` in ../frontend), so client-side routes
like /annotate or /admin/users work on refresh.
"""

import csv
import io
from collections import Counter, defaultdict
from datetime import datetime
from functools import wraps

from flask import Flask, Response, g, jsonify, request, send_from_directory, session
from werkzeug.middleware.proxy_fix import ProxyFix

import catalog
import db
import prompts_store
import users_store
from annotation_db import delete_records, get_record, load_annotation_records, save_record
from config import BASE_DIR, FRONTEND_DIST_DIR, KEYS, SESSION_COOKIE_SECURE
from iaa_store import (
    count_completed_iaa_reviews_by_annotation,
    fetch_iaa_review,
    initialize_iaa_storage,
    list_completed_iaa_annotation_ids_for_reviewer,
    list_completed_iaa_review_counts_by_region_and_reviewer,
    list_iaa_reviews_for_export,
    save_iaa_review,
)
from llm import generate_output
from peer_review import (
    assigned_records,
    build_review_payload,
    can_peer_review,
    is_accepted,
    review_row_to_answers,
)
from storage import csv_headers, is_complete, json_to_row, normalize_record, now_iso

PEER_REVIEW_GUIDELINES_PDF = "Inter-Annotator-Review-Guidelines.pdf"

app = Flask(__name__, static_folder=None)
app.secret_key = KEYS["FLASK_SECRET_KEY"]
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=SESSION_COOKIE_SECURE,
)
# Behind Render's (or any) HTTPS proxy, trust X-Forwarded-Proto/Host from one hop.
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)
initialize_iaa_storage()


# ============================================================ helpers

class ApiError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.message = message
        self.status = status


@app.errorhandler(ApiError)
def _handle_api_error(e):
    return jsonify({"error": e.message}), e.status


@app.errorhandler(db.DatabaseError)
def _handle_db_error(e):
    print(f"❌ Database error: {e}")
    return jsonify({"error": "A database error occurred. Please try again."}), 503


@app.errorhandler(ValueError)
def _handle_value_error(e):
    return jsonify({"error": str(e)}), 400


@app.before_request
def _load_user_and_guard_csrf():
    g.user = None
    username = session.get("username")
    if username:
        user = users_store.get_user(username)
        if user and user["active"]:
            g.user = user
        else:
            session.clear()
    # Mutating API calls must be JSON: browsers can't send cross-site JSON without a
    # CORS preflight, which (with SameSite=Lax cookies) blocks CSRF.
    if (
        request.path.startswith("/api/")
        and request.method in ("POST", "PUT", "PATCH", "DELETE")
        and not request.is_json
    ):
        return jsonify({"error": "Expected a JSON request body."}), 415


def _onboarding_done(user) -> bool:
    return user["role"] == "admin" or (user["profile_complete"] and not user["must_change_password"])


def login_required(allow_onboarding=False):
    def decorator(f):
        @wraps(f)
        def wrapper(*args, **kwargs):
            if not g.user:
                raise ApiError("Please log in.", 401)
            if not allow_onboarding and not _onboarding_done(g.user):
                raise ApiError("Please complete your profile first.", 403)
            return f(*args, **kwargs)
        return wrapper
    return decorator


def admin_required(f):
    @wraps(f)
    @login_required()
    def wrapper(*args, **kwargs):
        if g.user["role"] != "admin":
            raise ApiError("Admins only.", 403)
        return f(*args, **kwargs)
    return wrapper


def _json():
    return request.get_json(silent=True) or {}


def _acceptance_status(value) -> str:
    clean = str(value or "").strip().casefold().replace(" ", "_").replace("-", "_")
    if not clean:
        return "pending"
    if clean in {"yes", "true", "1", "validated", "accepted", "approved"}:
        return "accepted"
    if clean in {"needs_restructuring", "restructure", "needsrestructuring"}:
        return "needs_restructuring"
    return "rejected"


_STATUS_TO_STORED = {"accepted": "yes", "needs_restructuring": "needs_restructuring", "rejected": "no", "pending": ""}


def _parse_ts(record):
    raw = str(record.get("timestamp") or "").strip()
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00")).replace(tzinfo=None)
    except ValueError:
        return None


def _onboarded_usernames():
    return {u["username"].casefold() for u in users_store.list_users() if u["onboarded"]}


def _summary(record, review_counts, onboarded=None):
    """Compact row for tables/lists."""
    status = _acceptance_status(record.get("isAccept"))
    reviews = review_counts.get(record["id"], 0)
    return {
        "id": record["id"],
        "timestamp": record.get("timestamp", ""),
        "annotator_name": record.get("annotator_name", ""),
        "region": record.get("region", ""),
        "base_prompt": (record.get("prompts") or {}).get("base", ""),
        "identity_prompt": (record.get("prompts") or {}).get("identity", ""),
        "prompt_id": record.get("prompt_id"),
        "complete": is_complete(record),
        "status": status,
        "has_expert_review": bool(str(record.get("expert_reviews") or "").strip()),
        "annotator_addressed": str(record.get("annotator_addressed") or "").strip().lower() or "pending",
        "peer_review_count": reviews,
        "onboarded": None if onboarded is None else record.get("annotator_name", "").casefold() in onboarded,
    }


def _can_edit(record, user, review_counts) -> bool:
    if user["role"] != "admin" and record.get("annotator_name") != user["username"]:
        return False
    locked = review_counts.get(record["id"], 0) >= 1 and _acceptance_status(record.get("isAccept")) != "needs_restructuring"
    return not locked


def _csv_response(header, rows, filename):
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(header)
    writer.writerows(rows)
    return Response(
        buf.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ============================================================ config & auth

@app.get("/api/health")
def api_health():
    return jsonify({"ok": True})


@app.get("/api/config")
def api_config():
    """Study configuration for the frontend. Models are listed without their provider ids
    (annotators are blind to which model is which)."""
    settings = catalog.get_settings()
    return jsonify({
        "regions": catalog.active_region_names(),
        "axes": [
            {k: a[k] for k in ("key", "label", "description", "look_for", "example", "active")}
            for a in catalog.list_axes()
        ],
        "mechanisms": [{"name": m["name"], "description": m["description"]} for m in catalog.list_mechanisms()],
        "models": [{"key": m["key"], "label": m["label"], "active": m["active"]} for m in catalog.list_models()],
        "profile_fields": settings["profile_fields"],
        "ground_truth_words": {
            "min": settings["ground_truth_min_words"],
            "max": settings["ground_truth_max_words"],
        },
    })


def _me_payload(user):
    return {
        **user,
        "can_peer_review": can_peer_review(user),
        "onboarding_done": _onboarding_done(user),
    }


@app.get("/api/auth/me")
def api_me():
    if not g.user:
        return jsonify({"user": None})
    return jsonify({"user": _me_payload(g.user)})


@app.post("/api/auth/login")
def api_login():
    data = _json()
    user = users_store.authenticate(str(data.get("username") or ""), str(data.get("password") or ""))
    if not user:
        raise ApiError("Incorrect username or password.", 401)
    session.clear()
    session["username"] = user["username"]
    return jsonify({"user": _me_payload(user)})


@app.post("/api/auth/logout")
def api_logout():
    session.clear()
    return jsonify({"ok": True})


@app.put("/api/me/password")
@login_required(allow_onboarding=True)
def api_change_password():
    data = _json()
    users_store.change_own_password(g.user["username"], data.get("current_password"), data.get("new_password"))
    return jsonify({"user": _me_payload(users_store.get_user(g.user["username"]))})


@app.put("/api/me/profile")
@login_required(allow_onboarding=True)
def api_save_profile():
    user = users_store.save_profile(g.user["username"], _json().get("profile"))
    return jsonify({"user": _me_payload(user)})


# ============================================================ annotations

@app.get("/api/annotations")
@login_required()
def api_my_annotations():
    """The current user's annotations (admins: all, with ?scope=all)."""
    records = load_annotation_records()
    review_counts = count_completed_iaa_reviews_by_annotation()
    if not (g.user["role"] == "admin" and request.args.get("scope") == "all"):
        records = [r for r in records if r.get("annotator_name") == g.user["username"]]
    items = []
    for r in reversed(records):
        item = _summary(r, review_counts)
        item["editable"] = _can_edit(r, g.user, review_counts)
        items.append(item)
    return jsonify({"items": items})


@app.get("/api/annotations/<annotation_id>")
@login_required()
def api_get_annotation(annotation_id):
    record = get_record(annotation_id)
    if not record:
        raise ApiError("Annotation not found.", 404)
    user = g.user
    is_owner = record.get("annotator_name") == user["username"]
    if not (is_owner or user["role"] == "admin"):
        raise ApiError("You can only open your own annotations.", 403)
    review_counts = count_completed_iaa_reviews_by_annotation()
    return jsonify({
        "record": normalize_record(record, axis_keys=catalog.active_axis_keys()),
        "status": _acceptance_status(record.get("isAccept")),
        "editable": _can_edit(record, user, review_counts),
        "peer_review_count": review_counts.get(annotation_id, 0),
    })


def _record_from_payload(data, base=None, model_keys=None):
    """
    Merge the editable parts of a client payload onto `base` (an existing record or a new one).
    Outputs are limited to the record's models (`model_keys` for a new record), and every
    active axis is listed in each output.
    """
    record = dict(base or {})
    existing = (base or {}).get("outputs") or {}
    models = list(model_keys) if model_keys is not None else list(existing)
    incoming = data.get("outputs") or {}
    record["outputs"] = {m: incoming.get(m) or existing.get(m) or {} for m in models}
    record["ground_truth"] = data.get("ground_truth") or ""
    record["references"] = data.get("references") or ""
    if base and _acceptance_status(base.get("isAccept")) == "needs_restructuring":
        addressed = str(data.get("annotator_addressed") or "").strip().lower()
        record["annotator_addressed"] = addressed if addressed in ("yes", "no") else ""
    return normalize_record(record, axis_keys=catalog.active_axis_keys())


@app.post("/api/annotations")
@login_required()
def api_create_annotation():
    data = _json()
    region = g.user.get("region")
    if g.user["role"] == "admin":
        region = data.get("region") or region
    if region not in catalog.active_region_names():
        raise ApiError("Choose a region for this annotation." if g.user["role"] == "admin"
                       else "Your account has no region; ask an admin to set one.")
    prompt = prompts_store.get_prompt(data.get("prompt_id"))
    if not prompt:
        raise ApiError("Pick a prompt from the prompt list.", 404)
    records = load_annotation_records()
    mine = next((r for r in records if r.get("prompt_id") == prompt["id"]
                 and r.get("annotator_name") == g.user["username"]), None)
    if mine:
        return jsonify({"error": "You've already annotated this prompt.", "annotation_id": mine["id"]}), 409
    if not prompt["active"]:
        raise ApiError("This prompt is no longer available.", 409)
    taken = sum(1 for r in records if r.get("prompt_id") == prompt["id"])
    if prompt["max_annotations"] and taken >= prompt["max_annotations"]:
        raise ApiError("This prompt already has enough annotations. Pick another one.", 409)
    model_keys = [m["key"] for m in catalog.list_models(include_inactive=False)]
    if not model_keys:
        raise ApiError("No models are configured yet. Ask an admin to add one.", 409)
    # The record keeps the models that were active when it was created.
    record = _record_from_payload(data, model_keys=model_keys)
    record.update({
        "id": "", "timestamp": now_iso(), "annotator_name": g.user["username"], "region": region,
        "prompt_id": prompt["id"],
        "prompts": {"base": prompt["base_prompt"], "identity": prompt["identity_prompt"]},
    })
    saved = save_record(record)
    return jsonify({"record": saved, "editable": True, "status": "pending"}), 201


@app.put("/api/annotations/<annotation_id>")
@login_required()
def api_update_annotation(annotation_id):
    existing = get_record(annotation_id)
    if not existing:
        raise ApiError("Annotation not found.", 404)
    review_counts = count_completed_iaa_reviews_by_annotation()
    if not _can_edit(existing, g.user, review_counts):
        raise ApiError("This annotation has been peer-reviewed and can no longer be edited.", 403)
    saved = save_record(_record_from_payload(_json(), base=existing))
    return jsonify({"record": saved, "editable": True, "status": _acceptance_status(saved.get("isAccept"))})


@app.post("/api/generate/<model>")
@login_required()
def api_generate(model):
    prompt = str(_json().get("prompt") or "").strip()
    if not prompt:
        raise ApiError("The prompt is empty.")
    try:
        return jsonify({"text": generate_output(model, prompt)})
    except LookupError as e:
        raise ApiError(str(e), 404)
    except Exception as e:
        print(f"❌ {model} generation failed: {e}")
        raise ApiError(str(e), 502)


@app.get("/api/examples")
def api_examples():
    records = load_annotation_records()
    pinned = catalog.get_settings()["example_annotation_ids"]
    if pinned:
        by_id = {r.get("id"): r for r in records}
        selected = [by_id[i] for i in pinned if i in by_id]
    else:
        complete = [r for r in records if is_complete(r)]
        selected = list(reversed(complete[-5:]))
    examples = []
    for r in selected:
        r = normalize_record(r)
        examples.append({k: r[k] for k in ("id", "region", "prompts", "outputs", "ground_truth", "references")})
    return jsonify({"items": examples})


# ============================================================ prompt bank

def _prompt_usage(records):
    """prompt_id -> list of (annotator_name, annotation record)."""
    usage = defaultdict(list)
    for r in records:
        if r.get("prompt_id") is not None:
            usage[r["prompt_id"]].append(r)
    return usage


@app.get("/api/prompts")
@login_required()
def api_prompts():
    """Prompts for the annotator queue (active ones, plus any the user has already started)."""
    records = load_annotation_records()
    usage = _prompt_usage(records)
    items = []
    for p in prompts_store.list_prompts():
        used = usage.get(p["id"], [])
        mine = next((r for r in used if r.get("annotator_name") == g.user["username"]), None)
        full = bool(p["max_annotations"]) and len(used) >= p["max_annotations"]
        if not mine and (not p["active"] or full):
            continue
        items.append({
            "id": p["id"],
            "base_prompt": p["base_prompt"],
            "identity_prompt": p["identity_prompt"],
            "notes": p["notes"],
            "my_annotation": None if not mine else {
                "id": mine["id"],
                "complete": is_complete(mine),
                "status": _acceptance_status(mine.get("isAccept")),
            },
        })
    return jsonify({"items": items})


@app.get("/api/prompts/<int:prompt_id>")
@login_required()
def api_prompt(prompt_id):
    p = prompts_store.get_prompt(prompt_id)
    if not p or (not p["active"] and g.user["role"] != "admin"):
        raise ApiError("Prompt not found.", 404)
    return jsonify({"prompt": {k: p[k] for k in ("id", "base_prompt", "identity_prompt", "notes")}})


@app.get("/api/admin/prompts")
@admin_required
def api_admin_prompts():
    records = load_annotation_records()
    usage = _prompt_usage(records)
    items = []
    for p in reversed(prompts_store.list_prompts()):
        used = usage.get(p["id"], [])
        items.append({
            **p,
            "annotation_count": len(used),
            "complete_count": sum(1 for r in used if is_complete(r)),
            "accepted_count": sum(1 for r in used if _acceptance_status(r.get("isAccept")) == "accepted"),
        })
    return jsonify({"items": items})


@app.post("/api/admin/prompts")
@admin_required
def api_admin_create_prompts():
    data = _json()
    items = data.get("items") if isinstance(data.get("items"), list) else [data]
    created = prompts_store.create_prompts(items, g.user["username"])
    return jsonify({"items": created}), 201


@app.patch("/api/admin/prompts/<int:prompt_id>")
@admin_required
def api_admin_update_prompt(prompt_id):
    has_annotations = any(r.get("prompt_id") == prompt_id for r in load_annotation_records())
    try:
        prompt = prompts_store.update_prompt(prompt_id, _json(), has_annotations=has_annotations)
    except LookupError:
        raise ApiError("Prompt not found.", 404)
    return jsonify({"prompt": prompt})


@app.delete("/api/admin/prompts/<int:prompt_id>")
@admin_required
def api_admin_delete_prompt(prompt_id):
    if not prompts_store.get_prompt(prompt_id):
        raise ApiError("Prompt not found.", 404)
    if any(r.get("prompt_id") == prompt_id for r in load_annotation_records()):
        raise ApiError("This prompt has annotations; deactivate it instead of deleting it.", 409)
    prompts_store.delete_prompt(prompt_id)
    return jsonify({"ok": True})


# ============================================================ peer review

def _peer_review_guard():
    if not can_peer_review(g.user):
        raise ApiError("Peer review is available to onboarded annotators and admins.", 403)


@app.get("/api/peer-review")
@login_required()
def api_peer_review_queue():
    _peer_review_guard()
    records = load_annotation_records()
    done = list_completed_iaa_annotation_ids_for_reviewer(g.user["username"])
    items = []
    for r in assigned_records(records, g.user, _onboarded_usernames()):
        items.append({
            "id": r["id"],
            "region": r.get("region", ""),
            "annotator_name": r.get("annotator_name", "") if g.user["role"] == "admin" else None,
            "base_prompt": (r.get("prompts") or {}).get("base", ""),
            "timestamp": r.get("timestamp", ""),
            "reviewed": r["id"] in done,
        })
    return jsonify({"items": items})


def _assigned_record_or_403(annotation_id):
    record = get_record(annotation_id)
    if not record:
        raise ApiError("Annotation not found.", 404)
    if not is_accepted(record):
        raise ApiError("Only accepted annotations can be peer-reviewed.", 403)
    assigned = {r["id"] for r in assigned_records(load_annotation_records(), g.user, _onboarded_usernames())}
    if annotation_id not in assigned:
        raise ApiError("This annotation isn't assigned to you.", 403)
    return record


@app.get("/api/peer-review/<annotation_id>")
@login_required()
def api_peer_review_get(annotation_id):
    _peer_review_guard()
    record = normalize_record(_assigned_record_or_403(annotation_id))
    existing = fetch_iaa_review(annotation_id, g.user["username"])
    locked = bool(existing and existing.get("completed") and not existing.get("editable"))
    record.pop("annotator_name", None)  # reviews are blind
    for key in ("expert_reviews", "isAccept", "annotator_addressed"):
        record.pop(key, None)
    return jsonify({"record": record, "answers": review_row_to_answers(existing), "locked": locked})


@app.post("/api/peer-review/<annotation_id>")
@login_required()
def api_peer_review_submit(annotation_id):
    _peer_review_guard()
    record = _assigned_record_or_403(annotation_id)
    if record.get("annotator_name") == g.user["username"]:
        raise ApiError("You can't review your own annotation.", 403)
    try:
        save_iaa_review(build_review_payload(_json().get("answers"), g.user, record))
    except PermissionError:
        raise ApiError("This review has already been submitted and is locked.", 409)
    return jsonify({"ok": True})


@app.get("/api/files/peer-review-guidelines.pdf")
@login_required()
def api_peer_review_guidelines():
    return send_from_directory(BASE_DIR / "static", PEER_REVIEW_GUIDELINES_PDF)


# ============================================================ admin: annotations

SORTS = {
    "date_desc": (lambda r: r["_ts"], True),
    "date_asc": (lambda r: r["_ts"], False),
    "annotator": (lambda r: (r["annotator_name"].casefold(), r["_ts"]), False),
    "region": (lambda r: (r["region"].casefold(), r["_ts"]), False),
    "status": (lambda r: (["pending", "needs_restructuring", "rejected", "accepted"].index(r["status"]), r["_ts"]), False),
}


def _filtered_admin_records(apply_status=True):
    args = request.args
    region = args.get("region", "").strip()
    prompt_id = args.get("prompt_id", "").strip()
    annotator = args.get("annotator", "").strip().casefold()
    status = args.get("status", "").strip()
    onboarded_only = args.get("onboarded") == "only"
    include_incomplete = args.get("incomplete") == "show"
    sort_key, reverse = SORTS.get(args.get("sort", "date_desc"), SORTS["date_desc"])

    review_counts = count_completed_iaa_reviews_by_annotation()
    onboarded = _onboarded_usernames()
    out = []
    for r in load_annotation_records():
        s = _summary(r, review_counts, onboarded)
        if region and s["region"] != region:
            continue
        if prompt_id and str(s["prompt_id"]) != prompt_id:
            continue
        if annotator and annotator not in s["annotator_name"].casefold():
            continue
        if onboarded_only and not s["onboarded"]:
            continue
        if not include_incomplete and not s["complete"]:
            continue
        if apply_status and status == "reviewed" and s["status"] == "pending":
            continue
        if apply_status and status and status != "reviewed" and s["status"] != status:
            continue
        ts = _parse_ts(r)
        out.append((r, {**s, "_ts": ts.timestamp() if ts else 0.0}))
    out.sort(key=lambda pair: sort_key(pair[1]), reverse=reverse)
    return out


@app.get("/api/admin/annotations")
@admin_required
def api_admin_annotations():
    # Status counts ignore the status filter so every status chip keeps its number.
    unfiltered = [{k: v for k, v in s.items() if k != "_ts"} for _, s in _filtered_admin_records(apply_status=False)]
    counts = Counter(s["status"] for s in unfiltered)
    status = request.args.get("status", "").strip()
    summaries = [
        s for s in unfiltered
        if not status or (s["status"] != "pending" if status == "reviewed" else s["status"] == status)
    ]
    try:
        page = max(int(request.args.get("page", 1)), 1)
        page_size = min(max(int(request.args.get("page_size", 50)), 10), 500)
    except ValueError:
        page, page_size = 1, 50
    start = (page - 1) * page_size
    return jsonify({
        "items": summaries[start:start + page_size],
        "total": len(summaries),
        "page": page,
        "page_size": page_size,
        "counts": {s: counts.get(s, 0) for s in ("pending", "accepted", "needs_restructuring", "rejected")},
    })


@app.get("/api/admin/annotations.csv")
@admin_required
def api_admin_annotations_csv():
    records = [r for r, _ in _filtered_admin_records()]
    # Columns: every configured model/axis (in admin order), plus any only found in old records.
    model_keys = [m["key"] for m in catalog.list_models()]
    axis_keys = [a["key"] for a in catalog.list_axes()]
    for r in records:
        for model, kinds in (r.get("outputs") or {}).items():
            if model not in model_keys:
                model_keys.append(model)
            for block in (kinds or {}).values():
                for axis in (block or {}).get("hegemony") or {}:
                    if axis not in axis_keys:
                        axis_keys.append(axis)
    rows = [json_to_row(r, model_keys, axis_keys) for r in records]
    return _csv_response(csv_headers(model_keys, axis_keys), rows, f"annotations_{datetime.now():%Y%m%d_%H%M%S}.csv")


@app.put("/api/admin/annotations/<annotation_id>/review")
@admin_required
def api_admin_expert_review(annotation_id):
    record = get_record(annotation_id)
    if not record:
        raise ApiError("Annotation not found.", 404)
    data = _json()
    status = str(data.get("status") or "")
    if status not in _STATUS_TO_STORED:
        raise ApiError("Invalid status.")
    record.update({
        "isAccept": _STATUS_TO_STORED[status],
        "expert_reviews": str(data.get("expert_reviews") or "").strip(),
        # A fresh review requires the annotator to acknowledge the feedback again.
        "annotator_addressed": "",
    })
    saved = save_record(record)
    return jsonify({"record": saved, "status": _acceptance_status(saved["isAccept"])})


@app.post("/api/admin/annotations/delete")
@admin_required
def api_admin_delete():
    ids = [str(i) for i in (_json().get("ids") or [])]
    deleted = delete_records(ids)
    return jsonify({"deleted": deleted})


@app.get("/api/admin/peer-reviews.csv")
@admin_required
def api_admin_peer_reviews_csv():
    reviews = list_iaa_reviews_for_export()
    base = ["review_id", "annotation_id", "reviewer_name", "reviewer_region", "annotation_creator", "review_timestamp"]
    answer_keys = list(dict.fromkeys(k for r in reviews for k in r["answers"]))
    rows = [[r.get(c) for c in base] + [r["answers"].get(k) for k in answer_keys] for r in reviews]
    return _csv_response(base + answer_keys, rows, "peer_reviews.csv")


@app.get("/api/admin/stats")
@admin_required
def api_admin_stats():
    records = load_annotation_records()
    users = [u for u in users_store.list_users() if u["role"] == "annotator"]

    def bucket_for(name):
        return {"region": name, "annotations": 0, "reviewed": 0, "accepted": 0,
                "annotators": 0, "active_annotators": set()}

    per_region = {r["name"]: bucket_for(r["name"]) for r in catalog.list_regions()}
    for r in records:  # regions that only appear in older records
        if r.get("region") and r["region"] not in per_region:
            per_region[r["region"]] = bucket_for(r["region"])
    for u in users:
        if u.get("region") in per_region:
            per_region[u["region"]]["annotators"] += 1
    daily = Counter()
    status_counts = Counter()
    by_annotator = Counter()
    for r in records:
        status = _acceptance_status(r.get("isAccept"))
        status_counts[status] += 1
        by_annotator[r.get("annotator_name", "")] += 1
        bucket = per_region.get(r.get("region"))
        if bucket:
            bucket["annotations"] += 1
            bucket["reviewed"] += status != "pending"
            bucket["accepted"] += status == "accepted"
            bucket["active_annotators"].add(r.get("annotator_name"))
        ts = _parse_ts(r)
        if ts:
            daily[ts.date().isoformat()] += 1

    running, progress = 0, []
    for day in sorted(daily):
        running += daily[day]
        progress.append({"date": day, "count": daily[day], "cumulative": running})

    peer = defaultdict(list)
    for row in list_completed_iaa_review_counts_by_region_and_reviewer():
        peer[row["reviewer_region"]].append(
            {"reviewer": row["reviewer_name"], "completed": int(row["completed_review_count"] or 0)}
        )

    return jsonify({
        "totals": {
            "annotations": len(records),
            "complete": sum(1 for r in records if is_complete(r)),
            "annotators": len(users),
            "active_annotators": len([u for u in users if by_annotator.get(u["username"])]),
            "pending_review": status_counts.get("pending", 0),
            "accepted": status_counts.get("accepted", 0),
            "prompts": len(prompts_store.list_prompts()),
            "active_prompts": sum(1 for p in prompts_store.list_prompts() if p["active"]),
        },
        # What still needs configuring before annotators can work.
        "setup": {
            "regions": len(catalog.active_region_names()),
            "models": len(catalog.list_models(include_inactive=False)),
            "axes": len(catalog.active_axis_keys()),
            "active_prompts": sum(1 for p in prompts_store.list_prompts() if p["active"]),
            "annotators": len(users),
        },
        "status_counts": {s: status_counts.get(s, 0) for s in ("pending", "accepted", "needs_restructuring", "rejected")},
        "regions": [{**v, "active_annotators": len(v["active_annotators"])} for v in per_region.values()],
        "daily": progress,
        "top_annotators": [{"username": u, "annotations": c} for u, c in by_annotator.most_common(10) if u],
        "peer_reviews": [{"region": k, "reviewers": v} for k, v in sorted(peer.items())],
    })


# ============================================================ admin: configuration

def _model_used(key):
    return any(key in (r.get("outputs") or {}) for r in load_annotation_records())


def _tagged_axis_keys():
    """Axis keys tagged "yes" in at least one annotation."""
    used = set()
    for r in load_annotation_records():
        for kinds in (r.get("outputs") or {}).values():
            for block in (kinds or {}).values():
                for key, tag in ((block or {}).get("hegemony") or {}).items():
                    if (tag or {}).get("present") == "yes":
                        used.add(key)
    return used


def _not_found(fn):
    try:
        return fn()
    except LookupError as e:
        raise ApiError(str(e), 404)


@app.get("/api/admin/regions")
@admin_required
def api_admin_regions():
    items = [{**r, **catalog.region_usage(r["name"])} for r in catalog.list_regions()]
    return jsonify({"items": items})


@app.post("/api/admin/regions")
@admin_required
def api_admin_create_region():
    catalog.create_region(_json().get("name"))
    return jsonify({"ok": True}), 201


@app.patch("/api/admin/regions/<int:region_id>")
@admin_required
def api_admin_update_region(region_id):
    _not_found(lambda: catalog.update_region(region_id, _json()))
    return jsonify({"ok": True})


@app.delete("/api/admin/regions/<int:region_id>")
@admin_required
def api_admin_delete_region(region_id):
    _not_found(lambda: catalog.delete_region(region_id))
    return jsonify({"ok": True})


@app.get("/api/admin/models")
@admin_required
def api_admin_models():
    used = set()
    for r in load_annotation_records():
        used.update((r.get("outputs") or {}).keys())
    return jsonify({"items": [{**m, "used": m["key"] in used} for m in catalog.list_models()]})


@app.post("/api/admin/models")
@admin_required
def api_admin_create_model():
    catalog.create_model(_json())
    return jsonify({"ok": True}), 201


@app.patch("/api/admin/models/<key>")
@admin_required
def api_admin_update_model(key):
    _not_found(lambda: catalog.update_model(key, _json()))
    return jsonify({"ok": True})


@app.delete("/api/admin/models/<key>")
@admin_required
def api_admin_delete_model(key):
    _not_found(lambda: catalog.delete_model(key, used=_model_used(key)))
    return jsonify({"ok": True})


@app.get("/api/admin/axes")
@admin_required
def api_admin_axes():
    used = _tagged_axis_keys()
    return jsonify({
        "items": [{**a, "used": a["key"] in used} for a in catalog.list_axes()],
        "mechanisms": catalog.list_mechanisms(),
    })


@app.post("/api/admin/axes")
@admin_required
def api_admin_create_axis():
    catalog.create_axis(_json())
    return jsonify({"ok": True}), 201


@app.patch("/api/admin/axes/<key>")
@admin_required
def api_admin_update_axis(key):
    _not_found(lambda: catalog.update_axis(key, _json()))
    return jsonify({"ok": True})


@app.delete("/api/admin/axes/<key>")
@admin_required
def api_admin_delete_axis(key):
    _not_found(lambda: catalog.delete_axis(key, used=key in _tagged_axis_keys()))
    return jsonify({"ok": True})


@app.put("/api/admin/mechanisms")
@admin_required
def api_admin_replace_mechanisms():
    catalog.replace_mechanisms(_json().get("items"))
    return jsonify({"items": catalog.list_mechanisms()})


@app.post("/api/admin/framework/import")
@admin_required
def api_admin_import_framework():
    return jsonify(catalog.import_framework(_json()))


@app.get("/api/admin/settings")
@admin_required
def api_admin_settings():
    return jsonify({"settings": catalog.get_settings()})


@app.put("/api/admin/settings")
@admin_required
def api_admin_update_settings():
    return jsonify({"settings": catalog.update_settings(_json(), g.user["username"])})


@app.get("/api/admin/peer-review-groups")
@admin_required
def api_admin_peer_review_groups():
    groups = {g_["region"]: g_ for g_ in catalog.list_peer_review_groups()}
    annotators = [u for u in users_store.list_users() if u["role"] == "annotator"]
    items = []
    for r in catalog.list_regions():
        group = groups.get(r["name"])
        items.append({
            "region": r["name"],
            "active": r["active"],
            "seed": group["seed"] if group else "",
            "quotas": group["quotas"] if group else {},
            "annotators": [
                {"username": u["username"], "onboarded": u["onboarded"], "active": u["active"]}
                for u in annotators if u.get("region") == r["name"]
            ],
        })
    return jsonify({"items": items})


@app.put("/api/admin/peer-review-groups/<path:region>")
@admin_required
def api_admin_save_peer_review_group(region):
    known = {u["username"] for u in users_store.list_users() if u["role"] == "annotator" and u.get("region") == region}
    _not_found(lambda: catalog.save_peer_review_group(region, _json(), known))
    return jsonify({"ok": True})


# ============================================================ admin: users

@app.get("/api/admin/users")
@admin_required
def api_admin_users():
    counts = Counter(r.get("annotator_name") for r in load_annotation_records())
    users = [{**u, "annotation_count": counts.get(u["username"], 0)} for u in users_store.list_users()]
    return jsonify({"items": users})


@app.post("/api/admin/users")
@admin_required
def api_admin_create_user():
    data = _json()
    user = users_store.create_user(
        data.get("username"), data.get("password"), data.get("role") or "annotator",
        data.get("region") or None, data.get("onboarded", True), g.user["username"],
    )
    return jsonify({"user": user}), 201


@app.patch("/api/admin/users/<username>")
@admin_required
def api_admin_update_user(username):
    data = _json()
    target = users_store.get_user(username)
    if not target:
        raise ApiError("User not found.", 404)
    demoting = data.get("role") == "annotator" or data.get("active") is False
    if target["role"] == "admin" and demoting and users_store.count_admins() <= 1:
        raise ApiError("You can't remove the last active admin.")
    if target["username"] == g.user["username"] and demoting:
        raise ApiError("You can't deactivate or demote your own account.")
    try:
        user = users_store.update_user(
            username,
            region=data.get("region"),
            role=data.get("role"),
            onboarded=data.get("onboarded"),
            active=data.get("active"),
            password=data.get("password") or None,
        )
    except LookupError:
        raise ApiError("User not found.", 404)
    return jsonify({"user": user})


@app.delete("/api/admin/users/<username>")
@admin_required
def api_admin_delete_user(username):
    target = users_store.get_user(username)
    if not target:
        raise ApiError("User not found.", 404)
    if target["username"] == g.user["username"]:
        raise ApiError("You can't delete your own account.")
    if target["role"] == "admin" and users_store.count_admins() <= 1:
        raise ApiError("You can't delete the last admin.")
    if any(r.get("annotator_name") == target["username"] for r in load_annotation_records()):
        raise ApiError("This user has annotations; deactivate the account instead of deleting it.", 409)
    users_store.delete_user(target["username"])
    return jsonify({"ok": True})


# ============================================================ single-page app

@app.route("/api/<path:_unused>")
def api_not_found(_unused):
    return jsonify({"error": "Not found."}), 404


@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def spa(path):
    if not (FRONTEND_DIST_DIR / "index.html").exists():
        return Response(
            "The React app hasn't been built yet. Run `npm install && npm run build` in "
            "frontend/, or use the Vite dev server (`npm run dev`, http://localhost:5173).",
            status=503, mimetype="text/plain",
        )
    target = FRONTEND_DIST_DIR / path
    if path and target.is_file():
        return send_from_directory(FRONTEND_DIST_DIR, path)
    return send_from_directory(FRONTEND_DIST_DIR, "index.html")


if __name__ == "__main__":
    app.run(debug=True)
