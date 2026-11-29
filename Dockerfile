# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS dashboard
WORKDIR /build
COPY frontend/package*.json ./
RUN --mount=type=secret,id=proxy_ca \
    if [ -r /run/secrets/proxy_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca; fi \
    && npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim-bookworm AS runtime
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 ARTIFACT_DIR=/app/models/active \
    FRONTEND_DIR=/app/frontend/dist OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 \
    MKL_NUM_THREADS=1 DATABASE_URL=sqlite:////data/fraudlens.sqlite PORT=8000
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 util-linux ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 fraudlens && useradd --uid 10001 --gid 10001 --no-create-home fraudlens \
    && install -d -o fraudlens -g fraudlens /data
COPY requirements-runtime.txt ./
RUN --mount=type=secret,id=proxy_ca \
    if [ -r /run/secrets/proxy_ca ]; then export PIP_CERT=/run/secrets/proxy_ca; fi \
    && pip install --no-cache-dir -r requirements-runtime.txt
COPY ml ml/
COPY backend backend/
COPY --from=dashboard /build/dist frontend/dist/
COPY scripts/container-start.sh /usr/local/bin/fraudlens-start
COPY deploy/ /tmp/deploy/
RUN --mount=type=secret,id=proxy_ca \
    if [ -r /run/secrets/proxy_ca ]; then export SSL_CERT_FILE=/run/secrets/proxy_ca; fi \
    && mkdir -p "$ARTIFACT_DIR" \
    && if [ ! -f /tmp/deploy/serving.tar.gz ]; then \
         . /tmp/deploy/bundle.env \
         && python -c 'import sys, urllib.request; urllib.request.urlretrieve(sys.argv[1], sys.argv[2])' "$MODEL_BUNDLE_URL" /tmp/deploy/serving.tar.gz \
         && echo "$MODEL_BUNDLE_SHA256  /tmp/deploy/serving.tar.gz" | sha256sum -c -; \
       fi \
    && tar -xzf /tmp/deploy/serving.tar.gz -C "$ARTIFACT_DIR" \
    && python -c 'from ml.model_registry import active_directory, verify_bundle; verify_bundle(active_directory())' \
    && rm -rf /tmp/deploy
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=35s \
  CMD python -c 'import os, urllib.request; urllib.request.urlopen("http://127.0.0.1:" + os.environ.get("PORT", "8000") + "/api/health", timeout=4)'
ENTRYPOINT ["fraudlens-start"]
