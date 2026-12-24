"""FastAPI application entrypoint, CORS configuration, pool lifespan, and router registration."""

from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

import database
from models.schemas import HealthResponse
from routers import analysis, auth, dashboard, doubts, encouragement, lessons, quiz, students, summary


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Open the PostgreSQL ConnectionPool and initialize schema on startup, then close on shutdown."""
    database.open_pool()
    database.init_db()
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
