# app/main.py
import os
import asyncio
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from app.endpoints import auth as auth_router
from app.endpoints import news as news_router
from app.endpoints import github_oauth as github_router
from app.endpoints import debug as debug_router
from app.endpoints import register as register_router
from app.endpoints import wallet as wallet_router
from app.endpoints import deals as deals_router
from app.config import settings
from fastapi.middleware.cors import CORSMiddleware
from prometheus_fastapi_instrumentator import Instrumentator
from app.logger import configure_logging
from app.middleware import LoggingMiddleware
from app.metrics import metrics_to_json_file
from app.onchain_listener import run_onchain_listener
import structlog

# Настройка логирования (удалили локальную реализацию)
configure_logging(level=os.getenv("LOG_LEVEL", "INFO"))
log = structlog.get_logger("app.main")

app = FastAPI(title=settings.PROJECT_NAME)

# подключаем routers
app.include_router(auth_router.router)
app.include_router(news_router.router)
app.include_router(github_router.router)
app.include_router(debug_router.router)
app.include_router(register_router.router)
app.include_router(wallet_router.router)
app.include_router(deals_router.router)

# логирующий middleware (каждый запрос)
app.add_middleware(LoggingMiddleware)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Prometheus instrumentator (exposes /metrics)
instrumentator = Instrumentator()
instrumentator.instrument(app).expose(app, endpoint="/metrics")

# start dumper (метрики в JSON файл)
metrics_to_json_file(path="./app_metrics.json")

# global exception handler: логируем ошибки в JSON и возвращаем 500
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    # логируем структурно
    log = structlog.get_logger("app.exception")
    log.exception("unhandled_exception", path=str(request.url.path), method=request.method)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal Server Error"}
    )


async def _periodic_metrics_dump(path: str, interval: float = 10.0):
    while True:
        try:
            metrics_to_json_file(path)
        except Exception as e:
            log.exception("metrics_dump_failed", error=str(e))
        await asyncio.sleep(interval)

@app.on_event("startup")
async def startup_tasks():
    asyncio.create_task(_periodic_metrics_dump("./app_metrics.json", interval=10.0))
    asyncio.create_task(run_onchain_listener())
