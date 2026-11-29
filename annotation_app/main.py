"""
Cultural hegemony annotation portal — FastAPI JSON API + the built React app.

Run: uvicorn main:app --app-dir annotation_app
All data endpoints live under /api; every other path serves the single-page app from
../frontend/dist (run `npm run build` in ../frontend), so client-side routes work on refresh.
"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from starlette.middleware.sessions import SessionMiddleware

import config
import errors
import schema
from routers import config as config_routes
from routers import annotations, peer_review, prompts, reports, session, users
from services import users as user_service

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(_: FastAPI):
    schema.migrate()
    user_service.ensure_bootstrap_admin()
    yield


app = FastAPI(title="Hegemony annotation portal", lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json")
errors.install(app)


@app.middleware("http")
async def require_json_writes(request: Request, call_next):
    # Browsers can't send cross-site JSON without a CORS preflight, which (with SameSite=Lax
    # cookies) blocks CSRF. So every write must be JSON.
    if (
        request.url.path.startswith("/api/")
        and request.method in ("POST", "PUT", "PATCH", "DELETE")
        and not request.headers.get("content-type", "").startswith("application/json")
    ):
        return JSONResponse({"error": "Expected a JSON request body."}, status_code=415)
    return await call_next(request)


app.add_middleware(
    SessionMiddleware,
    secret_key=config.SECRET_KEY,
    session_cookie="session",
    max_age=14 * 24 * 3600,
    same_site="lax",
    https_only=config.SESSION_COOKIE_SECURE,
)

for router in (
    session.router, config_routes.router, users.router, prompts.router,
    annotations.router, peer_review.router, reports.router,
):
    app.include_router(router)


@app.get("/api/health")
def health():
    return {"ok": True}


@app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
def api_not_found(path: str):
    return JSONResponse({"error": "Not found."}, status_code=404)


@app.get("/{path:path}", include_in_schema=False)
def spa(path: str):
    dist = config.FRONTEND_DIST_DIR.resolve()
    if not (dist / "index.html").exists():
        return PlainTextResponse(
            "The React app hasn't been built yet. Run `npm install && npm run build` in frontend/, "
            "or use the Vite dev server (`npm run dev`, http://localhost:5173).",
            status_code=503,
        )
    target = (dist / path).resolve()
    if path and target.is_file() and target.is_relative_to(dist):
        return FileResponse(target)
    return FileResponse(dist / "index.html")
