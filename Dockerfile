# ---- 1. Build the React frontend -------------------------------------------
FROM node:22-slim AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- 2. Python runtime: Flask API + the built frontend ---------------------
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    APP_ENV=production
WORKDIR /app

# sqlite3 CLI for backups from Render's Shell tab
RUN apt-get update && apt-get install -y --no-install-recommends sqlite3 && rm -rf /var/lib/apt/lists/*

COPY annotation_app/requirements.txt annotation_app/requirements.txt
RUN pip install --no-cache-dir -r annotation_app/requirements.txt

COPY annotation_app/ annotation_app/
# config.FRONTEND_DIST_DIR = <repo>/frontend/dist
COPY --from=frontend /build/dist frontend/dist

# Render sets $PORT. Model calls can take up to 180 s, hence the long timeout.
# One process with threads keeps SQLite writes simple while requests wait on the model API.
CMD gunicorn --chdir annotation_app --workers 1 --threads 8 --timeout 200 \
    --bind 0.0.0.0:${PORT:-10000} app:app
