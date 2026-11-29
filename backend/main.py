import asyncio
from contextlib import asynccontextmanager, suppress
import logging
import os

import numpy as np
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool

from backend.database.store import Store
from backend.routes.api import api, socket
from backend.services.guards import Guard, Jobs, problem
from backend.services.model import ModelService
from backend.services.replay import ReplayManager
from backend.settings import Settings
from ml.model_registry import active_directory

LOG = logging.getLogger(__name__)


def create_app(settings=None, artifacts=None, frontend=None):
    settings = settings or Settings.from_env()
    frontend = Path(frontend or os.getenv("FRONTEND_DIR", "frontend/dist"))

    @asynccontextmanager
    async def lifespan(app):
        state = app.state
        state.settings = settings
        state.store = Store(settings.database)
        await run_in_threadpool(state.store.migrate)
        state.jobs = Jobs()
        state.explanation_lock = asyncio.Lock()
        state.counters = dict.fromkeys(("requests", "errors", "server_errors", "inference_payloads", "missing_payloads"), 0)
        try:
            state.model = await run_in_threadpool(ModelService, artifacts or active_directory())
        except FileNotFoundError:
            LOG.warning("A validated model bundle is unavailable. Health will return 503.")
            state.model = None
        state.replay = ReplayManager(state.model, state.store, state.jobs)
        if state.model and settings.prime_rows and not (await run_in_threadpool(state.store.history, 1))["total"]:
            size = min(settings.prime_rows, state.replay.length)
            frame, labels, _ = state.model.replay_items(0, state.replay.length)
            sample = np.unique(np.linspace(0, state.replay.length - 1, size).astype(int))
            rows = await run_in_threadpool(state.model.records, frame.iloc[sample], "replay", None, labels[sample], sample)
            await run_in_threadpool(state.store.insert, rows)

        async def sweep():
            while True:
                await run_in_threadpool(state.store.prune, settings.retention_days, settings.retention_rows)
                await asyncio.sleep(60)

        cleanup = asyncio.create_task(sweep())
        try:
            yield
        finally:
            cleanup.cancel()
            with suppress(asyncio.CancelledError):
                await cleanup
            await state.replay.close()
            await run_in_threadpool(state.jobs.close)
            state.store.engine.dispose()

    app = FastAPI(title="FraudLens API", version="1.0", lifespan=lifespan,
                  description="Educational transaction screening on the ULB European cardholder benchmark.")
    app.add_middleware(Guard)
    if settings.origins:
        app.add_middleware(CORSMiddleware, allow_origins=list(settings.origins),
                           allow_methods=["GET", "POST"], allow_headers=["Content-Type", "X-Replay-ID", "X-Replay-Token"])

    @app.exception_handler(HTTPException)
    async def http_error(_, error):
        return problem(error.status_code, f"http_{error.status_code}", str(error.detail))

    @app.exception_handler(RequestValidationError)
    async def invalid(request: Request, error):
        issues = [{"field": ".".join(map(str, entry["loc"])), "message": entry["msg"], "type": entry["type"]}
                  for entry in error.errors()[:30]]
        if request.url.path in ("/api/predict", "/api/predict/batch", "/api/explain"):
            counters = request.app.state.counters
            counters["inference_payloads"] += 1
            counters["missing_payloads"] += int(any(entry["type"] == "missing" for entry in error.errors()))
        return problem(422, "validation_error", "Check the submitted fields.", fields=issues)

    @app.exception_handler(Exception)
    async def internal(_, error):
        LOG.error("Unhandled API error", exc_info=error)
        return problem(500, "internal_error", "The service could not complete the request.")

    @app.middleware("http")
    async def accepted(request, call_next):
        result = await call_next(request)
        if request.url.path in ("/api/predict", "/api/predict/batch", "/api/explain") and result.status_code == 200:
            request.app.state.counters["inference_payloads"] += 1
        result.headers["X-Content-Type-Options"] = "nosniff"
        result.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        return result

    app.include_router(api)
    app.include_router(socket)
    if (frontend / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=frontend / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    async def dashboard(path: str):
        if path.startswith(("api/", "ws/")) or not (frontend / "index.html").is_file():
            raise HTTPException(404, "Route not found.")
        return FileResponse(frontend / "index.html", headers={"Cache-Control": "no-cache"})

    return app


app = create_app()
