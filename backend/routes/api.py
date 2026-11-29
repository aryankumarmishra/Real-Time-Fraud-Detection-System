from typing import Annotated, Literal
import asyncio
import hmac
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

import pandas as pd
from fastapi import APIRouter, Header, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse

from backend.schemas.transactions import Batch, Features, StreamStart, ThresholdRequest
from ml.data_loader import FEATURES
from ml.monitoring import drift_report
from ml.threshold_optimization import tradeoffs

api = APIRouter(prefix="/api")
socket = APIRouter()
Risk = Literal["Low risk", "Requires review", "High risk", "Flagged"]
Source = Literal["manual", "batch", "replay"]


def ready(request):
    model = request.app.state.model
    if model is None:
        raise HTTPException(503, "No validated model bundle is loaded.")
    return model


@api.get("/health", tags=["System"])
def health(request: Request):
    model = request.app.state.model
    result = {"status": "operational" if model else "unavailable",
              "model_version": model.version if model else None}
    return JSONResponse(result, status_code=200 if model else 503)


@api.get("/models", tags=["Models"])
def models(request: Request):
    return {"items": ready(request).report["models"]}


@api.get("/models/active", tags=["Models"])
def active(request: Request):
    model = ready(request)
    return {"id": model.active["id"], "name": model.active["name"], "version": model.version,
            "registry_version": model.manifest["registry_version"], "thresholds": model.thresholds,
            "features": FEATURES, "selection_reason": model.report["selection_reason"]}


@api.get("/dataset/examples", tags=["Dataset"])
def examples(request: Request):
    return ready(request).examples()


@api.get("/dataset/insights", tags=["Dataset"])
def dataset(request: Request):
    return ready(request).report["dataset"]


@api.get("/evaluation", tags=["Models"])
def evaluation(request: Request):
    model = ready(request)
    keys = ("version", "generated_at", "git_commit", "selected", "selection_reason", "test",
            "test_curves", "importance", "anomaly", "costs")
    return {**{key: model.report[key] for key in keys}, "validation": model.active["metrics"]}


@api.get("/experiments", tags=["Models"])
def experiments(request: Request):
    return ready(request).experiments


async def score(request, entries, source):
    model = ready(request)
    state = request.app.state
    frame = pd.DataFrame(entries, columns=FEATURES)

    def perform():
        return state.store.insert(model.records(frame, source))

    return await state.jobs.run(perform)


@api.post("/predict", tags=["Predictions"])
async def predict(request: Request, entry: Features):
    return (await score(request, [entry.model_dump()], "manual"))[0]


@api.post("/predict/batch", tags=["Predictions"])
async def batch(request: Request, entry: Batch):
    return {"items": await score(request, [item.model_dump() for item in entry.transactions], "batch")}


@asynccontextmanager
async def explanation_slot(lock):
    try:
        await asyncio.wait_for(lock.acquire(), timeout=.75)
    except TimeoutError as error:
        raise HTTPException(503, "Explanation capacity is full. Retry shortly.") from error
    try:
        yield
    finally:
        lock.release()


@api.post("/explain", tags=["Predictions"])
async def explain(request: Request, entry: Features):
    model = ready(request)
    async with explanation_slot(request.app.state.explanation_lock):
        return await request.app.state.jobs.run(model.explain, entry.model_dump(), timeout=8)


@api.get("/transactions/{transaction_id}/explanation", tags=["Predictions"])
async def explain_transaction(request: Request, transaction_id: str):
    model = ready(request)
    state = request.app.state
    row = await state.jobs.run(state.store.get, transaction_id)
    if row is None or row["reference"] is None or row["model_version"] != model.version:
        raise HTTPException(404, "A matching retained replay transaction was not found.")
    async with explanation_slot(state.explanation_lock):
        return await state.jobs.run(model.explain, model.example(row["reference"]), timeout=8)


@api.get("/transactions", tags=["Monitoring"])
def history(request: Request, risk: Risk | None = None, source: Source | None = None,
            q: Annotated[str | None, Query(max_length=40)] = None,
            limit: Annotated[int, Query(ge=1, le=100)] = 20,
            offset: Annotated[int, Query(ge=0, le=50000)] = 0):
    return request.app.state.store.history(limit, offset, risk, q, source)


@api.get("/metrics", tags=["Monitoring"])
def metrics(request: Request):
    model = ready(request)
    state = request.app.state
    requests = state.counters["requests"]
    valid = state.counters["inference_payloads"]
    return {**state.store.metrics(model.version, model.replay["features"][:, 0]), "version": model.version,
            "api_error_rate": state.counters["errors"] / max(requests, 1),
            "server_error_rate": state.counters["server_errors"] / max(requests, 1),
            "missing_feature_request_rate": state.counters["missing_payloads"] / max(valid, 1)}


@api.get("/monitoring", tags=["Monitoring"])
def monitoring(request: Request, export: bool = False):
    model = ready(request)
    data = {**metrics(request), **drift_report(request.app.state.store.drift_rows(model.version),
                                             model.report["dataset"]["features"])}
    if export:
        return JSONResponse(data, headers={"Content-Disposition": "attachment; filename=fraudlens-monitoring.json"})
    return data


@api.post("/threshold/simulate", tags=["Models"])
def simulate(request: Request, settings: ThresholdRequest):
    model = ready(request)
    costs = {key: model.report["costs"][key] if getattr(settings, key) is None else getattr(settings, key)
             for key in ("missed_fraud", "false_alert", "manual_review")}
    labels, scores = model.validation["labels"], model.validation["scores"]
    best = model.thresholds["review"]
    points = sorted({0, .0001, .001, .003, .007, .01, .02, .03, .05, .075, .1, .15, .2,
                     *[i / 100 for i in range(25, 101, 5)], best, settings.threshold})
    rows = tradeoffs(labels, scores, [settings.threshold, *points], costs)
    return {"current": rows[0], "curve": rows[1:], "default_threshold": best, "costs": costs,
            "sample_size": len(labels), "split": "validation"}


@api.post("/stream/session", tags=["Replay"])
async def create_replay(request: Request):
    ready(request)
    manager = request.app.state.replay
    replay = manager.create()
    return {**manager.status(replay), "token": replay.token}


@api.post("/stream/{action}", tags=["Replay"])
async def control_replay(request: Request, action: Literal["start", "pause", "reset"],
                         settings: StreamStart, x_replay_id: Annotated[str, Header()] = "",
                         x_replay_token: Annotated[str, Header()] = ""):
    ready(request)
    manager = request.app.state.replay
    replay = manager.authorize(x_replay_id, x_replay_token)
    return await manager.control(replay, action, settings.speed)


@api.post("/admin/prune", tags=["Administration"], include_in_schema=False)
def prune(request: Request, authorization: Annotated[str, Header()] = ""):
    state = request.app.state
    token = state.settings.admin_token
    if not token or not hmac.compare_digest(f"Bearer {token}", authorization):
        raise HTTPException(403, "A configured administrative credential is required.")
    state.store.prune(state.settings.retention_days, state.settings.retention_rows)
    return {"ok": True}


@socket.websocket("/ws/transactions")
async def transaction_socket(ws: WebSocket):
    manager = ws.app.state.replay
    origin = ws.headers.get("origin")
    if origin and urlsplit(origin).netloc != ws.headers.get("host") and origin not in ws.app.state.settings.origins:
        await ws.close(1008)
        return
    offered = ws.scope.get("subprotocols", [])
    try:
        if len(offered) != 3 or offered[0] != "fraudlens":
            raise HTTPException(401)
        replay = manager.authorize(offered[1], offered[2])
        queue = manager.subscribe(replay.id)
    except HTTPException:
        await ws.close(1008)
        return
    await ws.accept(subprotocol="fraudlens")
    try:
        await ws.send_json({"type": "stream", "stream": manager.status(replay)})
        while True:
            event = asyncio.create_task(queue.get())
            inbound = asyncio.create_task(ws.receive())
            done, pending = await asyncio.wait([event, inbound], timeout=20,
                                               return_when=asyncio.FIRST_COMPLETED)
            for task in pending:
                task.cancel()
            await asyncio.gather(*pending, return_exceptions=True)
            if inbound in done and inbound.result()["type"] == "websocket.disconnect":
                break
            if event in done:
                await asyncio.wait_for(ws.send_json(event.result()), 5)
            elif not done:
                await asyncio.wait_for(ws.send_json({"type": "heartbeat"}), 5)
    except (WebSocketDisconnect, TimeoutError, RuntimeError):
        pass
    finally:
        manager.queues.pop(queue, None)
