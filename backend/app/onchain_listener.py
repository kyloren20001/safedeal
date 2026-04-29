import asyncio
import structlog

logger = structlog.get_logger("app.onchain_listener")


async def run_onchain_listener():
    """
    MVP stub: сюда подключается web3.py подписка на события контракта.
    Пока только heartbeat, чтобы каркас был интегрирован в startup.
    """
    while True:
        logger.info("onchain_listener_heartbeat")
        await asyncio.sleep(30)
