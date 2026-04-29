# app/logger.py
import logging
import sys
import structlog
from pythonjsonlogger import jsonlogger

def configure_logging(level: str = "INFO"):
    """
    Настройка логирования:
    - stdout -> JSON (python-json-logger) для совместимости с Logstash/ELK
    - structlog processors для структурных сообщений
    - перехват логов uvicorn/asyncio
    """
    log_level = getattr(logging, level.upper(), logging.INFO)

    # ---------------------------------------------------
    # 1) root logger (stdout в JSON)
    # ---------------------------------------------------
    root = logging.getLogger()
    root.setLevel(log_level)
    # удаляем старые хендлеры, если были
    for h in list(root.handlers):
        root.removeHandler(h)

    stream_handler = logging.StreamHandler(sys.stdout)
    # jsonlogger: сохраняет поля как JSON (timestamp, levelname, name, message, ...)
    formatter = jsonlogger.JsonFormatter(
        '%(asctime)s %(levelname)s %(name)s %(message)s'
    )
    stream_handler.setFormatter(formatter)
    root.addHandler(stream_handler)

    # По желанию — снизить логирование библиотек
    logging.getLogger("asyncio").setLevel(logging.WARNING)
    logging.getLogger("sqlalchemy").setLevel(logging.WARNING)
    logging.getLogger("uvicorn.access").setLevel(logging.INFO)

    # ---------------------------------------------------
    # 2) structlog
    # ---------------------------------------------------
    structlog.configure(
        processors=[
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso"),
            structlog.processors.StackInfoRenderer(),
            structlog.processors.format_exc_info,
            structlog.stdlib.ProcessorFormatter.wrap_for_formatter,
        ],
        context_class=dict,
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.stdlib.BoundLogger,
        cache_logger_on_first_use=True,
    )

    formatter = structlog.stdlib.ProcessorFormatter(
        processor=structlog.processors.JSONRenderer(),
        foreign_pre_chain=[
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso"),
        ],
    )
    for h in root.handlers:
        h.setFormatter(formatter)
