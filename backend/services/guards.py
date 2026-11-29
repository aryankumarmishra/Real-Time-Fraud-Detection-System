import asyncio
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
import logging
import time
import uuid

from fastapi import HTTPException
from starlette.responses import JSONResponse

LOG = logging.getLogger("fraudlens.requests")
MAX_BODY = 256 * 1024


def problem(status, code, message, **kwargs):
    return JSONResponse({"error": {"code": code, "message": message, **kwargs}}, status)


class Guard:
    def __init__(self, app):
        self.app = app
        self.buckets = OrderedDict()

    def observe(self, scope, state):
        request = (scope.get("client") or ("unknown",))[0]
        path, method = scope["path"], scope["method"]
        category, maximum = "read", 240
        if path == "/api/explain" or path.endswith("/explanation"):
            category, maximum = "explain", 20
        elif path == "/api/stream/session":
            category, maximum = "session", 8
        elif method == "POST":
            category, maximum = "mutation", 90
        key = (request, category)
        window = int(time.monotonic() // 60)
        previous, count = self.buckets.pop(key, (window, 0))
        count = count + 1 if previous == window else 1
        self.buckets[key] = (window, count)
        if len(self.buckets) > 4096:
            self.buckets.popitem(last=False)
        state["requests"] += 1
        return count <= maximum

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            await self.app(scope, receive, send)
            return
        counters = scope["app"].state.counters
        rid = uuid.uuid4().hex[:12]
        status = 500
        start = time.perf_counter()

        async def observe_send(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                message["headers"] = list(message["headers"]) + [(b"x-request-id", rid.encode())]
            await send(message)

        try:
            if not self.observe(scope, counters):
                response = problem(429, "rate_limited", "Request rate exceeded. Retry in a minute.")
                response.headers["Retry-After"] = "60"
                await response(scope, receive, observe_send)
                return
            if scope["method"] in ("POST", "PUT", "PATCH"):
                body = bytearray()
                while True:
                    message = await receive()
                    if message["type"] == "http.disconnect":
                        return
                    body.extend(message.get("body", b""))
                    if len(body) > MAX_BODY:
                        await problem(413, "body_too_large", "Request exceeds 256 KiB.")(scope, receive, observe_send)
                        return
                    if not message.get("more_body"):
                        break
                delivered = False

                async def bounded_receive():
                    nonlocal delivered
                    if delivered:
                        return await receive()
                    delivered = True
                    return {"type": "http.request", "body": bytes(body), "more_body": False}

                await self.app(scope, bounded_receive, observe_send)
            else:
                await self.app(scope, receive, observe_send)
        finally:
            counters["errors"] += int(status >= 400)
            counters["server_errors"] += int(status >= 500)
            LOG.info("%s %s %d %.1fms %s", scope["method"], scope["path"], status,
                     (time.perf_counter() - start) * 1000, rid)


class Jobs:
    """Keep a slot occupied until native inference finishes, including on response timeout."""
    def __init__(self, workers=2):
        self.pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="scoring")
        self.slots = asyncio.Semaphore(workers)

    async def run(self, function, *args, timeout=8):
        try:
            await asyncio.wait_for(self.slots.acquire(), timeout=.75)
        except TimeoutError as error:
            raise HTTPException(503, "Inference capacity is full. Retry shortly.") from error
        try:
            future = asyncio.get_running_loop().run_in_executor(self.pool, function, *args)
        except BaseException:
            self.slots.release()
            raise

        def finished(result):
            self.slots.release()
            if not result.cancelled():
                result.exception()

        future.add_done_callback(finished)
        try:
            return await asyncio.wait_for(asyncio.shield(future), timeout)
        except TimeoutError as error:
            raise HTTPException(504, "Inference response timed out.") from error

    def close(self):
        self.pool.shutdown(wait=True, cancel_futures=True)
