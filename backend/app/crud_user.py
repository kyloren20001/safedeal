#app/crud_user.py
from typing import Optional
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from app.models.user import User
from app.session import async_session
from app.security import hash_password, verify_password
from sqlalchemy.ext.asyncio import AsyncSession

async def get_user_by_email(session: AsyncSession, email: str):
    q = select(User).where(User.email == email)
    res = await session.execute(q)
    return res.scalars().first()

async def create_user(session: AsyncSession, **kwargs):
    # kwargs expected to contain 'password' or 'hashed_password'
    raw_password = kwargs.pop("password", None)
    if raw_password:
        kwargs["hashed_password"] = hash_password(raw_password)
    user = User(**kwargs)
    session.add(user)
    try:
        await session.commit()
        await session.refresh(user)
        return user
    except IntegrityError:
        await session.rollback()
        raise

async def set_user_auth_token(session: AsyncSession, user_id: int, token: str) -> Optional[User]:
    q = select(User).where(User.id == user_id)
    res = await session.execute(q)
    user = res.scalars().first()
    if not user:
        return None

    user.auth_token = token
    try:
        await session.commit()
        await session.refresh(user)
        return user
    except Exception:
        await session.rollback()
        raise

async def clear_user_auth_token(session: AsyncSession, user_id: int) -> Optional[User]:
    q = select(User).where(User.id == user_id)
    res = await session.execute(q)
    user = res.scalars().first()
    if not user:
        return None
    user.auth_token = None
    try:
        await session.commit()
        await session.refresh(user)
        return user
    except Exception:
        await session.rollback()
        raise
async def get_user_by_token(session: AsyncSession, token: str) -> Optional[User]:
    q = select(User).where(User.auth_token == token)
    res = await session.execute(q)
    return res.scalars().first()
async def get_user_by_id(session: AsyncSession, user_id: int) -> Optional[User]:
    q = select(User).where(User.id == user_id)
    res = await session.execute(q)
    return res.scalars().first()
