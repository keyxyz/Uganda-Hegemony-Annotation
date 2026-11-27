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

COPY annotation_app/requirements.txt annotation_app/requirements.txt
RUN pip install --no-cache-dir -r annotation_app/requirements.txt

COPY annotation_app/ annotation_app/
# config.FRONTEND_DIST_DIR = <repo>/frontend/dist
COPY --from=frontend /build/dist frontend/dist

# Most hosts set $PORT (default 10000). Model calls can take up to 180 s, hence the long timeout.
# Data lives in Turso, so the container is stateless; threads cover requests waiting on the model API.
CMD gunicorn --chdir annotation_app --workers 2 --threads 8 --timeout 200 \
    --bind 0.0.0.0:${PORT:-10000} app:app
