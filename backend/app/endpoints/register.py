# app/endpoints/register.py
from fastapi import APIRouter, Depends, status, HTTPException, Response
from app.dynamic import RegistrationSchema, UserOut
from app.session import async_session
from sqlalchemy.ext.asyncio import AsyncSession
from app.crud_user import get_user_by_email, create_user
from app.config import settings
from app import security
from pydantic import BaseModel, EmailStr
from app.metrics import increment_user_registered
import structlog

router = APIRouter(prefix="/register", tags=["register"])
logger = structlog.get_logger("app.register")


async def get_db() -> AsyncSession:
    async with async_session() as s:
        yield s

@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def register(data: RegistrationSchema, db: AsyncSession = Depends(get_db)):
    payload = data.dict()
    email = payload.get("email")
    if not email:
        raise HTTPException(status_code=400, detail="email required")
    existing = await get_user_by_email(db, email)
    if existing:
        logger.warning("register_existing_email", email=email)
        raise HTTPException(status_code=400, detail="User already exists")
    try:
        user = await create_user(db, **payload)
    except Exception as e:
        logger.exception("Error creating user")
        raise HTTPException(status_code=500, detail="Could not create user")
    increment_user_registered()
    logger.info("user_created", user_id=user.id, email=user.email)
    return user
