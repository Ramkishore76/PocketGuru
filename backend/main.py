"""FastAPI application entrypoint, CORS configuration, pool lifespan, and router registration."""

from contextlib import asynccontextmanager
import logging
import os
from typing import AsyncIterator

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import database
from models.schemas import HealthResponse
from routers import analysis, auth, dashboard, doubts, encouragement, lessons, quiz, students, summary

logger = logging.getLogger(__name__)
_IS_SERVERLESS = bool(os.getenv("VERCEL") or os.getenv("AWS_LAMBDA_FUNCTION_NAME"))


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Open the PostgreSQL ConnectionPool and initialize schema on startup, then close on shutdown."""
    try:
        database.open_pool()
        database.init_db()
    except database.DatabaseError as exc:
        if not _IS_SERVERLESS:
            raise
        # In serverless deployments, stay alive so /api/health and error handlers return clear JSON.
        logger.warning("Startup DB initialization skipped: %s", exc)
    try:
        yield
    finally:
        database.close_pool()


app = FastAPI(
    title="PocketGuru API",
    description="Offline-first AI study companion backend.",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(database.DatabaseError)
async def database_error_handler(_request: Request, exc: database.DatabaseError) -> JSONResponse:
    """Return a clean HTTP 503 JSON error instead of crashing or leaking connection details."""
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.get("/health", response_model=HealthResponse, tags=["Health"])
def health_check() -> HealthResponse:
    """Check API and PostgreSQL database connectivity via SELECT 1."""
    db_ok = database.health_check()
    return HealthResponse(
        status="ok" if db_ok else "degraded",
        app="PocketGuru API",
        database=db_ok,
    )


for router_module in (
    auth,
    students,
    lessons,
    summary,
    quiz,
    analysis,
    doubts,
    encouragement,
    dashboard,
):
    module_router = getattr(router_module, "router", None)
    if module_router is not None:
        app.include_router(module_router)
