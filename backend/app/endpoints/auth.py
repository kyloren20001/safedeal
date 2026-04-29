# app/endpoints/auth.py
from fastapi import APIRouter, Depends, status, HTTPException, Cookie, Response
from app.dynamic import RegistrationSchema, UserOut
from app.session import async_session
from sqlalchemy.ext.asyncio import AsyncSession
from app.crud_user import get_user_by_email, create_user, get_user_by_token, clear_user_auth_token, set_user_auth_token
from app.redis_client import redis_client
from app.config import settings
from app import security
from pydantic import BaseModel, EmailStr, Field
import structlog
from datetime import timedelta
import jwt

router = APIRouter(prefix="/auth", tags=["auth"])
logger = structlog.get_logger("app.auth")


async def get_db() -> AsyncSession:
    async with async_session() as s:
        yield s

class LoginSchema(BaseModel):
    email: EmailStr = Field(..., min_length=5, max_length=50, description="Электронная почта")
    password: str = Field(..., min_length=5, max_length=50, description="Пароль от 5 до 50 символов")

@router.post("/login")
async def login(data: LoginSchema, response: Response, db: AsyncSession = Depends(get_db)):
    user = await get_user_by_email(db, data.email)
    if not user or not security.verify_password(data.password, user.hashed_password):
        logger.warning("invalid_login", email=data.email)
        raise HTTPException(status_code=401, detail="Invalid credentials")

    access_token, access_jti, access_exp = security.create_token(subject=str(user.id),
                                                                 expires_seconds=int(settings.ACCESS_TOKEN_EXPIRE_SECONDS),
                                                                 token_type="access")
    access_ttl = int((access_exp - security._now()).total_seconds())
    refresh_token, refresh_jti, refresh_exp = security.create_token(subject=str(user.id),
                                                                    expires_seconds=int(settings.REFRESH_TOKEN_EXPIRE_SECONDS),
                                                                    token_type="refresh")
    refresh_ttl = int((refresh_exp - security._now()).total_seconds())
    try:
        await redis_client.setex(f"access:{access_jti}", access_ttl, str(user.id))
        await redis_client.setex(f"refresh:{refresh_jti}", refresh_ttl, str(user.id))
    except Exception as e:
        logger.exception("redis_set_failed", user_id=user.id)

    # Optionally: OLD OLD OLD
    try:
        await set_user_auth_token(db, user.id, access_token)
    except Exception as e:
        logger.exception("Failed to persist auth token in DB for user %s", user.id)
    response.set_cookie(
        key="access_token",
        value=access_token,
        httponly=True,
        secure=settings.SECURE_COOKIES,
        samesite="lax",
        max_age=access_ttl,
        path="/",
    )
    
    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        httponly=True,
        secure=settings.SECURE_COOKIES,
        samesite="lax",
        max_age=refresh_ttl,
        path="/auth/refresh",
    )

    logger.info("user_logged_in", user_id=user.id, email=user.email)

    return {
        "message": "logged_in",
        "access_token": access_token,
        "token_type": "bearer"
    }

# REFRESH 
@router.post("/refresh")
async def refresh_token(response: Response, refresh_token: str | None = Cookie(default=None)):
    if not refresh_token:
        raise HTTPException(status_code=401, detail="No refresh token provided")
    try:
        payload = security.decode_token(refresh_token)
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Refresh token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid refresh token")

    if payload.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Token is not a refresh token")

    refresh_jti = payload.get("jti")
    user_id = payload.get("sub")

    if not refresh_jti or not user_id:
        raise HTTPException(status_code=401, detail="Malformed refresh token")
    stored = await redis_client.get(f"refresh:{refresh_jti}")
    if not stored:
        logger.warning("Refresh token not found in redis (possibly revoked or reused): jti=%s", refresh_jti)
        raise HTTPException(status_code=401, detail="Refresh token revoked or not recognized")

    # delete old refresh jti
    try:
        await redis_client.delete(f"refresh:{refresh_jti}")
    except Exception as e:
        logger.exception("Failed to delete old refresh jti from redis: %s", refresh_jti)
    # issue new access + refresh
    access_token, access_jti, access_exp = security.create_token(subject=str(user_id),
                                                                 expires_seconds=int(settings.ACCESS_TOKEN_EXPIRE_SECONDS),
                                                                 token_type="access")
    access_ttl = int((access_exp - security._now()).total_seconds())

    new_refresh_token, new_refresh_jti, new_refresh_exp = security.create_token(subject=str(user_id),
                                                                                expires_seconds=int(settings.REFRESH_TOKEN_EXPIRE_SECONDS),
                                                                                token_type="refresh")
    refresh_ttl = int((new_refresh_exp - security._now()).total_seconds())
    # store new JTIs
    try:
        await redis_client.setex(f"access:{access_jti}", access_ttl, str(user_id))
        await redis_client.setex(f"refresh:{new_refresh_jti}", refresh_ttl, str(user_id))
    except Exception as e:
        logger.exception("Failed to store new JTIs in redis for user %s", user_id)
    response.set_cookie(
        key="access_token",
        value=access_token,
        httponly=True,
        secure=settings.SECURE_COOKIES,
        samesite="lax",
        max_age=access_ttl,
        path="/",
    )
    response.set_cookie(
        key="refresh_token",
        value=new_refresh_token,
        httponly=True,
        secure=settings.SECURE_COOKIES,
        samesite="lax",
        max_age=refresh_ttl,
        path="/auth/refresh",
    )

    logger.info("Refresh successful for user_id=%s", user_id)
    return {"message": "refreshed"}

# LOGOUT
@router.post("/logout")
async def logout_user(
    response: Response,
    access_token: str | None = Cookie(default=None),
    refresh_token: str | None = Cookie(default=None),
):
    for token, kind in ((access_token, "access"), (refresh_token, "refresh")):
        if not token:
            continue
        try:
            payload = security.decode_token(token, verify_exp=False)
            jti = payload.get("jti")
            if jti:
                try:
                    await redis_client.delete(f"{kind}:{jti}")
                except Exception as e:
                    logger.exception("Failed to delete %s jti=%s from redis", kind, jti)
        except Exception:
            logger.debug("Could not decode token during logout (ignoring)")

    response.delete_cookie(key="access_token", path="/")
    response.delete_cookie(key="refresh_token", path="/auth/refresh")

    logger.info("Logout called")
    return {"message": "logged_out"}
