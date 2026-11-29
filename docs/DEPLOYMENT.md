# Deployment and operations

## Verified public instance

The production Railway deployment serves benchmark bundle `20261129-063404-76274b69` from one CPU replica with a mounted 500 MB SQLite volume. Browser checks exercised all 10 routes at desktop and mobile sizes, single scoring, CSV upload and download, SHAP, threshold simulation, and replay start, pause and reset. Public API checks independently confirmed health, predictions, a 100-row batch and WebSocket events. [Public dashboard](https://fraudlens-production-c147dd93.up.railway.app) · [Health check](https://fraudlens-production-c147dd93.up.railway.app/api/health)

| Serving measurement | Observed |
|---|---:|
| Median single-row scoring, 15 warmed requests | 4.69 ms |
| Nearest-rank P95 single-row scoring, 15 warmed requests | 9.42 ms |
| Median end-to-end HTTP time from the verification environment | 137.46 ms |
| Model scoring throughput for one 100-row batch | 17,497 rows/s |

The benchmark cycled through anonymised held-out examples. Scoring times cover the calibrated classifier and Isolation Forest together. The measured batch rate excludes database writes and network time. These observations describe the tested deployment and request sample.

## Container release

A single Docker image compiles the React frontend and serves it from FastAPI. One Uvicorn worker owns WebSocket connections and replay session controls. The production candidate is packaged locally with `python -m scripts.package_bundle`. For local releases, place the bundle at `deploy/serving.tar.gz`. Automated builds fetch the SHA-pinned bundle listed in `deploy/bundle.env` and verify both the archive digest and internal manifest. The main Git branch carries source, sample-independent tests and documentation.

Railway can build from the public GitHub repository. Select the root Dockerfile, publish an HTTPS domain, and attach a volume at `/data`. The health check uses `/api/health`. The entrypoint sets volume ownership and drops privileges before starting Uvicorn. `PORT` is configurable. There are no GPU or paid external model APIs. Set a private `ADMIN_TOKEN` to enable the retention operation. The shipped instance keeps it disabled by default.

Use `docker compose up --build` for a local named volume. For PostgreSQL, set `DATABASE_URL` to a PostgreSQL connection string. Alembic upgrades the app schema at startup. The ledger retains seven days and targets 50,000 records by default. The cleanup process runs each minute and removes at most 1,000 over-limit records per pass. Deployment currently uses single-process replay and rate-limit state. Scaling requires a shared broker, shared rate limiting, and coordinated schema migration.

## Security and runtime boundaries

- Same-origin API calls are the default. Cross-origin development uses an explicit `CORS_ORIGINS` allowlist. The replay socket verifies origin and validates a scoped session capability.
- The request body limit is 256 KiB. Each scoring request can contain up to 100 rows. There are two inference slots, 32 concurrent replay sockets, and six simultaneous replay loops. Slow consumers receive a backpressure notice and can refill from the ledger.
- The API stores generated references, the amount, feature bins and scoring outputs. It does not accept card numbers, CVVs, customer names or arbitrary metadata. Never submit real private financial data to the public demo.
- Per-peer request budgets and local counters reset on worker restart. Behind a gateway that does not propagate trusted client identity, users can share a budget. Use edge rate limits and verified ingress identity for a larger public installation.
- Replay tokens remain in memory on the server and expire after inactivity or a restart. A reset returns the session cursor to zero and preserves audit history.
- The private MLflow tracking database and artifacts belong in a training environment. Bind its UI only to authorised private interfaces. Never use untrusted Joblib artifacts. Any deployment manifest should point to a reviewed version and checksum.

## Release verification

Check health, score a held-out example, fetch a SHAP explanation, and move a replay session through start, pause and reset. Confirm that the WebSocket delivers a recorded prediction. Inspect the page routes on desktop and mobile. Confirm `/api/threshold/simulate` uses validation scores and that `/api/experiments` exposes a read-only snapshot.
