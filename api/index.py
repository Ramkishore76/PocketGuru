"""Vercel Serverless ASGI entrypoint exposing the PocketGuru FastAPI app under /api."""

from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from main import app as backend_app  # noqa: E402


class StripApiPrefixMiddleware:
    """Strip a leading /api prefix so Vercel rewrites match existing FastAPI routes."""

    def __init__(self, asgi_app, prefix: str = "/api") -> None:
        self._app = asgi_app
        self._prefix = prefix

    async def __call__(self, scope, receive, send) -> None:
        if scope.get("type") in ("http", "websocket"):
            path = scope.get("path", "")
            if path == self._prefix:
                scope = {**scope, "path": "/"}
            elif path.startswith(self._prefix + "/"):
                scope = {**scope, "path": path[len(self._prefix):]}
        await self._app(scope, receive, send)


app = StripApiPrefixMiddleware(backend_app, prefix="/api")
