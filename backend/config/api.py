"""Root Django Ninja API configuration, global error handlers, and health checks."""

from __future__ import annotations

from django.core.cache import cache
from django.db import connection
from django.http import HttpRequest, HttpResponse
from ninja import NinjaAPI, Schema, Status

from apps.accounts.api import router as accounts_router
from apps.core.policies import DomainError
from apps.scheduler.api import router as scheduler_router
from apps.worlds.api import router as worlds_router

api = NinjaAPI(
    title="Bloodstone Questboard API",
    version="0.1.0",
    urls_namespace="api-v1",
)


class ErrorOut(Schema):
    code: str
    detail: str


class HealthOut(Schema):
    status: str
    database: str
    cache: str


@api.exception_handler(DomainError)
def handle_domain_error(request: HttpRequest, exc: DomainError) -> HttpResponse:
    return api.create_response(
        request,
        {"code": exc.error_code, "detail": exc.message},
        status=exc.status_code,
    )


@api.get(
    "/health",
    response={200: HealthOut, 503: HealthOut},
    auth=None,
    tags=["system"],
    operation_id="get_health",
)
def health_check(request: HttpRequest) -> Status[HealthOut]:
    """Liveness & readiness check verifying PostgreSQL and Valkey/cache connectivity."""
    db_status = "ok"
    cache_status = "ok"

    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1;")
            cursor.fetchone()
    except Exception:
        db_status = "error"

    try:
        cache.set("health:ping", "1", timeout=5)
        if cache.get("health:ping") != "1":
            cache_status = "error"
    except Exception:
        cache_status = "error"

    healthy = db_status == "ok" and cache_status == "ok"
    payload = HealthOut(
        status="ok" if healthy else "degraded",
        database=db_status,
        cache=cache_status,
    )
    return Status(200 if healthy else 503, payload)


api.add_router("", accounts_router)
api.add_router("", worlds_router)
api.add_router("", scheduler_router)
