# app/middleware.py
import time
import uuid
from starlette.middleware.base import BaseHTTPMiddleware
from fastapi import Request
import structlog
from prometheus_client import Counter, Histogram

REQUEST_COUNT = Counter('http_requests_total', 'Total HTTP requests', ['method','path','status'])
REQUEST_LATENCY = Histogram('http_request_latency_seconds', 'Request latency seconds', ['method','path'])

logger = structlog.get_logger("app.middleware")

class LoggingMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        request_id = request.headers.get("X-Request-Id") or str(uuid.uuid4())
        method = request.method
        path = request.url.path
        start = time.time()

        # добавим контекст в structlog для данного запроса
        bound_logger = logger.bind(request_id=request_id, remote_addr=request.client.host if request.client else None)

        try:
            response = await call_next(request)
            status = response.status_code
            return response
        except Exception as exc:
            # логируем исключение (structlog добавит stacktrace благодаря processors)
            bound_logger.exception("unhandled_exception", method=method, path=path, exc=exc)
            raise
        finally:
            latency = time.time() - start
            status = locals().get("status", 500)
            REQUEST_COUNT.labels(method=method, path=path, status=str(status)).inc()
            REQUEST_LATENCY.labels(method=method, path=path).observe(latency)
            bound_logger.info(
                "http_request",
                method=method,
                path=path,
                status=status,
                latency_ms=int(latency * 1000),
            )
