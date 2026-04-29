# app/endpoints/github_oauth.py
import secrets
import logging
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession
import httpx
from app.session import async_session
from app.redis_client import redis_client   # ваш redis.asyncio.Redis instance
from app.config import settings
from app.crud_user import get_user_by_email, create_user, get_user_by_id, set_user_auth_token
from app import security

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger("app.auth.oauth")


async def get_db() -> AsyncSession:
    async with async_session() as s:
        yield s


# Step 1: redirect user to GitHub to authorize
@router.get("/github/login")
async def github_login(response: Response, next: str | None = None):
    """
    Redirects user to GitHub OAuth authorize URL.
    Optional `next` param will be preserved and stored in Redis keyed by state.
    """
    state = secrets.token_urlsafe(32)
    # store state -> next (or blank) in redis with short TTL (2 minutes)
    try:
        await redis_client.setex(f"oauth:github:state:{state}", 120, next or "")
    except Exception:
        logger.exception("Failed to write oauth state to Redis")
        # still proceed (but CSRF protection will be weaker)
    params = {
        "client_id": settings.GITHUB_CLIENT_ID,
        "redirect_uri": settings.GITHUB_OAUTH_CALLBACK,
        "scope": getattr(settings, "GITHUB_OAUTH_SCOPE", "read:user user:email"),
        "state": state,
        # optional: allow_signup=false to disable prompt to create accounts
    }
    url = f"https://github.com/login/oauth/authorize?{urlencode(params)}"
    return RedirectResponse(url)


@router.get("/github/callback")
async def github_callback(request: Request, response: Response, state: str | None = None, code: str | None = None, db: AsyncSession = Depends(get_db)):
    """
    Exchange code -> access_token, fetch user info, create/get local user,
    create JWT, persist it and set cookie; finally return JSON with token.
    """
    if not state or not code:
        raise HTTPException(status_code=400, detail="Missing state or code")

    # validate state from redis
    try:
        stored = await redis_client.get(f"oauth:github:state:{state}")
    except Exception:
        logger.exception("Redis error when validating oauth state")
        stored = None

    if stored is None:
        # absent OR redis error -> treat as invalid state
        raise HTTPException(status_code=400, detail="Invalid or expired state")
    # remove state key to avoid replay
    try:
        await redis_client.delete(f"oauth:github:state:{state}")
    except Exception:
        logger.exception("Failed to delete oauth state key")

    # 1) Exchange code for access token
    token_url = "https://github.com/login/oauth/access_token"
    async with httpx.AsyncClient(timeout=10.0) as client:
        headers = {"Accept": "application/json"}
        payload = {
            "client_id": settings.GITHUB_CLIENT_ID,
            "client_secret": settings.GITHUB_CLIENT_SECRET,
            "code": code,
            "redirect_uri": settings.GITHUB_OAUTH_CALLBACK,
            "state": state,
        }
        try:
            r = await client.post(token_url, data=payload, headers=headers)
            r.raise_for_status()
            token_data = r.json()
        except httpx.HTTPError:
            logger.exception("Failed to exchange code for token at GitHub")
            raise HTTPException(status_code=502, detail="Failed to exchange code with provider")

    access_token = token_data.get("access_token")
    if not access_token:
        logger.error("No access_token in response: %s", token_data)
        raise HTTPException(status_code=400, detail="Invalid code exchange response")

    # 2) Fetch user profile from GitHub
    async with httpx.AsyncClient(timeout=10.0) as client:
        try:
            # primary profile
            r = await client.get("https://api.github.com/user", headers={"Authorization": f"token {access_token}", "Accept": "application/json"})
            r.raise_for_status()
            profile = r.json()
            # emails (to get primary verified email if not in profile)
            r2 = await client.get("https://api.github.com/user/emails", headers={"Authorization": f"token {access_token}", "Accept": "application/json"})
            r2.raise_for_status()
            emails = r2.json()
        except httpx.HTTPError:
            logger.exception("Failed to fetch user info from GitHub")
            raise HTTPException(status_code=502, detail="Failed to fetch user info")

    # determine email: prefer primary, verified
    email = None
    for e in emails:
        if e.get("primary") and e.get("verified"):
            email = e.get("email")
            break
    if not email and emails:
        # fallback to first email
        email = emails[0].get("email")

    # fallback to login-based pseudo-email if absolutely necessary (not ideal)
    if not email:
        gh_login = profile.get("login")
        email = f"{gh_login}@users.noreply.github.com" if gh_login else None

    if not email:
        raise HTTPException(status_code=400, detail="No email available from GitHub account")

    # 3) find or create local user
    user = await get_user_by_email(db, email)
    created = False
    if not user:
        # create user record (fill any fields you want from profile)
        payload = {
            "email": email,
            "first_name": profile.get("name") or profile.get("login"),
            "hashed_password": None,
        }
        try:
            user = await create_user(db, **payload)
            created = True
        except Exception:
            logger.exception("Failed to create user from GitHub profile")
            raise HTTPException(status_code=500, detail="Failed to create user")

    # 4) Создаём внутренние JWT (наш) — access + refresh (rotate-on-use model)
    # используем create_token чтобы получить token, jti и exp
    access_token, access_jti, access_exp = security.create_token(
        subject=str(user.id),
        expires_seconds=int(settings.ACCESS_TOKEN_EXPIRE_SECONDS),
        token_type="access",
    )
    refresh_token, refresh_jti, refresh_exp = security.create_token(
        subject=str(user.id),
        expires_seconds=int(settings.REFRESH_TOKEN_EXPIRE_SECONDS),
        token_type="refresh",
    )

    # TTLs в секундах
    access_ttl = int((access_exp - security._now()).total_seconds())
    refresh_ttl = int((refresh_exp - security._now()).total_seconds())

    # (опционально) удаляем старые записи по user.auth_token если были (как у вас раньше)
    try:
        if getattr(user, "auth_token", None):
            await redis_client.delete(f"jwt:{user.auth_token}")
    except Exception:
        logger.exception("Failed to delete old auth token from Redis for user %s", user.id)

    # Сохраняем новый access в БД (опционально, для совместимости)
    try:
        await set_user_auth_token(db, user.id, access_token)
    except Exception:
        logger.exception("Failed to persist new auth token in DB for user %s", user.id)

    # Записываем allowlist JTIs в Redis: access:<jti> и refresh:<jti>
    try:
        await redis_client.setex(f"access:{access_jti}", access_ttl, str(user.id))
        await redis_client.setex(f"refresh:{refresh_jti}", refresh_ttl, str(user.id))
        # (опционально) сохраните старую совместимую запись jwt:<token> если нужно
        try:
            await redis_client.setex(f"jwt:{access_token}", access_ttl, str(user.id))
        except Exception:
            logger.debug("Optional jwt:<token> write failed (non-fatal)")
    except Exception:
        logger.exception("Failed to write token JTIs to Redis for user id=%s", user.id)

    logger.info("Setting cookies for GitHub OAuth (access+refresh)")

    # Устанавливаем cookies: access и refresh (refresh только на /auth/refresh)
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

    logger.info("User logged in via GitHub (id=%s)", user.id)

    return {
        "message": "logged_in",
        "access_token": access_token,
        "token_type": "bearer",
    }

