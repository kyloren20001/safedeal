# app/endpoints/debug.py
from fastapi import APIRouter, Request, Depends, HTTPException
from app.session import async_session
from sqlalchemy.ext.asyncio import AsyncSession
from app.crud_user import get_user_by_id
from app.endpoints.news import get_current_user  # импорт зависимости аутентификации

router = APIRouter(prefix="/debug", tags=["debug"])

async def get_db() -> AsyncSession:
    async with async_session() as s:
        yield s

@router.get("/whoami")
async def whoami(request: Request, user=Depends(get_current_user)):
    """
    Возвращаем компактно данные аутентифицированного пользователя.
    Если пользователь не аутентифицирован, get_current_user бросит HTTPException(401).
    """
    return {
        "id": user.id,
        "email": user.email,
        "is_admin": bool(user.is_admin),
        "is_verified": bool(getattr(user, "is_verified", False))
    }
