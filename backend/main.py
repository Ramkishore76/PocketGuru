"""FastAPI application entrypoint, CORS configuration, and router registration."""

from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

import database
from models.schemas import HealthResponse
from routers import analysis, dashboard, doubts, encouragement, lessons, quiz, summary


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Initialize SQLite tables when the application starts."""
    database.init_db()
    yield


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
    """Return basic service health status."""
    return HealthResponse(status="ok", app="PocketGuru API")


for router_module in (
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
