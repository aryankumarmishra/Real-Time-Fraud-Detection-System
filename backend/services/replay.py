import asyncio
from contextlib import suppress
from dataclasses import dataclass, field
import logging
import secrets
import time

from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool

LOG = logging.getLogger(__name__)


@dataclass
class Replay:
    id: str
    token: str
    cursor: int = 0
    speed: float = 1
    running: bool = False
    touched: float = field(default_factory=time.monotonic)
    task: asyncio.Task | None = None
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)


class ReplayManager:
    def __init__(self, model, store, jobs):
        self.model, self.store, self.jobs = model, store, jobs
        self.length = len(model.replay["features"]) if model else 0
        self.sessions = {}
        self.queues = {}

    def status(self, replay):
        return {"id": replay.id, "cursor": replay.cursor, "length": self.length,
                "speed": replay.speed, "running": replay.running}

    def create(self):
        cutoff = time.monotonic() - 3600
        for key, session in list(self.sessions.items()):
            if session.touched < cutoff and not session.running:
                del self.sessions[key]
        if len(self.sessions) >= 48:
            raise HTTPException(503, "Replay session capacity reached.")
        replay = Replay(secrets.token_hex(12), secrets.token_urlsafe(24))
        self.sessions[replay.id] = replay
        return replay

    def authorize(self, session_id, token):
        replay = self.sessions.get(session_id)
        if replay is None or not secrets.compare_digest(replay.token, token):
            raise HTTPException(401, "A valid replay session token is required.")
        replay.touched = time.monotonic()
        return replay

    def subscribe(self, session_id):
        if len(self.queues) >= 32:
            raise HTTPException(503, "WebSocket capacity reached.")
        queue = asyncio.Queue(maxsize=48)
        self.queues[queue] = session_id
        return queue

    def publish(self, session_id, message):
        for queue, subscribed in self.queues.items():
            if subscribed == session_id:
                if queue.full():
                    # Drop this stale buffer and let the client refill from the persisted ledger.
                    while not queue.empty():
                        queue.get_nowait()
                    queue.put_nowait({"type": "backpressure", "message": "Refresh recent history."})
                queue.put_nowait(message)

    async def _loop(self, replay):
        try:
            while replay.running and replay.cursor < self.length:
                frame, labels, _ = self.model.replay_items(replay.cursor, replay.cursor + 1)
                try:
                    records = await self.jobs.run(self.model.records, frame, "replay", replay.id,
                                                  labels, [replay.cursor])
                except HTTPException as error:
                    if error.status_code == 503:
                        await asyncio.sleep(.5)
                        continue
                    raise
                records = await run_in_threadpool(self.store.insert, records)
                replay.cursor += 1
                replay.touched = time.monotonic()
                self.publish(replay.id, {"type": "prediction", "item": records[0],
                                        "stream": self.status(replay)})
                await asyncio.sleep(1 / replay.speed)
        except asyncio.CancelledError:
            raise
        except Exception:
            LOG.exception("Replay stopped")
            self.publish(replay.id, {"type": "error", "message": "Replay stopped. Resume to retry."})
        finally:
            replay.running = False
            await run_in_threadpool(self.store.update_session, replay)
            self.publish(replay.id, {"type": "stream", "stream": self.status(replay)})

    async def control(self, replay, action, speed):
        async with replay.lock:
            if action == "start" and replay.cursor < self.length:
                replay.speed = speed
                if not replay.running:
                    if sum(session.running for session in self.sessions.values()) >= 6:
                        raise HTTPException(503, "All replay slots are occupied.")
                    replay.running = True
                    replay.task = asyncio.create_task(self._loop(replay))
            elif action != "start":
                replay.running = False
                if replay.task and not replay.task.done():
                    # Wait for the current ledger write so pause/reset cannot race the cursor.
                    await replay.task
                if action == "reset":
                    replay.cursor = 0
            await run_in_threadpool(self.store.update_session, replay)
            self.publish(replay.id, {"type": "stream", "stream": self.status(replay)})
            return self.status(replay)

    async def close(self):
        tasks = [session.task for session in self.sessions.values() if session.task and not session.task.done()]
        for task in tasks:
            task.cancel()
        for task in tasks:
            with suppress(asyncio.CancelledError):
                await task
