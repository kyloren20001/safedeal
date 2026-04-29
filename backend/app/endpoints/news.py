import asyncio
import structlog
from typing import List, Optional
from app import security

from fastapi import APIRouter, Depends, HTTPException, Cookie, status, Response
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from app.session import async_session
from app.crud_user import get_user_by_id
from app.redis_client import redis_client    # <- use the existing variable you said not to change
from app.models import news as news_models
from app.metrics import increment_news_created

import jwt as pyjwt  

router = APIRouter(prefix="/news", tags=["news"])
logger = structlog.get_logger("app.news")



async def get_db() -> AsyncSession:
    async with async_session() as s:
        yield s


async def get_current_user(
        access_token: str | None = Cookie(default=None),
        db: AsyncSession = Depends(get_db)):

    logger.info("get_current_user_called", has_access_cookie=bool(access_token))

    if not access_token:
        logger.warning("No access_token cookie found")
        raise HTTPException(status_code=401, detail="Not authenticated")

    # decode token
    try:
        payload = security.decode_token(access_token)
    except pyjwt.ExpiredSignatureError:
        logger.warning("Access token expired")
        raise HTTPException(status_code=401, detail="Access token expired")
    except pyjwt.InvalidTokenError:
        logger.warning("Invalid access token")
        raise HTTPException(status_code=401, detail="Invalid token")

    if payload.get("type") != "access":
        logger.warning("Token provided is not access token")
        raise HTTPException(status_code=401, detail="Not an access token")

    jti = payload.get("jti")
    if not jti:
        logger.warning("Access token missing jti")
        raise HTTPException(status_code=401, detail="Invalid token payload")

    redis_key = f"access:{jti}"
    try:
        user_id_raw = await asyncio.wait_for(redis_client.get(redis_key), timeout=1.0)
    except asyncio.TimeoutError as e:
        logger.exception("redis_get_timeout", key=redis_key)
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    except Exception as e:
        logger.exception("Redis error while validating access token: %s", e)
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    if not user_id_raw:
        logger.info("No redis entry for access jti", key=redis_key)
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    user_id = user_id_raw.decode() if isinstance(user_id_raw, (bytes, bytearray)) else str(user_id_raw)
    logger.info(f"Resolved user_id: {user_id}")

    user = await get_user_by_id(db, int(user_id))
    if not user:
        logger.warning(f"User not found in DB for id: {user_id}")
        raise HTTPException(status_code=401, detail="User not found")

    logger.info(f"User authenticated: {user.email} (id: {user.id})")
    return user



# --- Pydantic schemas ---
class NewsCreate(BaseModel):
    title: str
    content: str
    editable: bool = False


class CommentCreate(BaseModel):
    content: str


class CommentOut(BaseModel):
    id: int
    news_id: int
    author_id: int
    author_email: Optional[str] = None
    content: str
    created_at: Optional[str]


class NewsOut(BaseModel):
    id: int
    author_id: int
    author_email: Optional[str] = None
    title: str
    content: str
    editable: bool
    created_at: Optional[str]
    comments: List[CommentOut] = []


# --- Endpoints ---

@router.get("/verify-token")
async def verify_token(access_token: str = Cookie(...)):
    """
    Проверяем что токен валиден и есть в Redis.
    Отдаём тип токена и флаг существования по jti.
    """
    try:
        payload = security.decode_token(access_token)
    except Exception as e:
        return {"valid": False, "reason": "invalid_token", "details": str(e)}

    token_type = payload.get("type")
    jti = payload.get("jti")
    if not jti:
        return {"valid": False, "reason": "no_jti"}

    redis_key = f"{token_type}:{jti}"
    try:
        stored = await redis_client.get(redis_key)
    except Exception:
        stored = None

    return {
        "valid": bool(stored),
        "token_type": token_type,
        "redis_key": redis_key,
        "user_id": stored.decode() if stored and isinstance(stored, (bytes, bytearray)) else stored
    }

@router.get("", response_model=List[NewsOut])
async def list_news(db: AsyncSession = Depends(get_db)):
    q = await db.execute(select(news_models.News))
    rows = q.scalars().all()
    
    result: List[NewsOut] = []
    for n in rows:
        comments_serialized: List[CommentOut] = []
        for c in getattr(n, "comments", []):
            # try to fetch comment author's email
            comment_author_email = None
            try:
                ca = await get_user_by_id(db, int(c.author_id))
                comment_author_email = getattr(ca, "email", None) if ca else None
            except Exception:
                comment_author_email = None

            comments_serialized.append(
                CommentOut(
                    id=c.id,
                    news_id=c.news_id,
                    author_id=c.author_id,
                    author_email=comment_author_email,
                    content=c.content,
                    created_at=c.created_at.isoformat() if c.created_at else None,
                )
            )

        # fetch author email for news
        author_email = None
        try:
            author = await get_user_by_id(db, int(n.author_id))
            author_email = getattr(author, "email", None) if author else None
        except Exception:
            logger.exception("Failed to fetch author for news id=%s", n.id)
            author_email = None

        result.append(
            NewsOut(
                id=n.id,
                author_id=n.author_id,
                author_email=author_email,
                title=n.title,
                content=n.content,
                editable=n.editable,
                created_at=n.created_at.isoformat() if n.created_at else None,
                comments=comments_serialized,
            )
        )
    return result


# --- Изменённый create_news: допускаем создание только верифицированным пользователям или админам ---
@router.post("", status_code=status.HTTP_201_CREATED, response_model=NewsOut)
async def create_news(payload: NewsCreate, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    # Разрешаем создавать новость только верифицированным авторам или админам
    if not (getattr(user, "is_verified", False) or getattr(user, "is_admin", False)):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only verified authors or admins can create news")

    n = news_models.News(
        author_id=user.id,
        title=payload.title,
        content=payload.content,
        editable=payload.editable,
    )
    db.add(n)
    await db.commit()
    await db.refresh(n)

    increment_news_created()
    logger.info("news_created", news_id=n.id, author_id=n.author_id)

    return NewsOut(
        id=n.id,
        author_id=n.author_id,
        author_email=getattr(user, "email", None),
        title=n.title,
        content=n.content,
        editable=n.editable,
        created_at=n.created_at.isoformat() if n.created_at else None,
        comments=[],
    )

# --- Новый эндпоинт: обновление (редактирование) новости ---
@router.put("/{news_id}", response_model=NewsOut)
async def update_news(news_id: int, payload: NewsCreate, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    q = await db.execute(select(news_models.News).where(news_models.News.id == news_id))
    n = q.scalar_one_or_none()
    if not n:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="News not found")

    # Разрешено редактировать только владельцу новости или админу
    if not (getattr(user, "is_admin", False) or user.id == n.author_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not allowed to edit this news")

    # Обновляем поля
    n.title = payload.title
    n.content = payload.content
    n.editable = payload.editable

    db.add(n)
    await db.commit()
    await db.refresh(n)

    comments_serialized: List[CommentOut] = []
    for c in getattr(n, "comments", []):
        comment_author_email = None
        try:
            ca = await get_user_by_id(db, int(c.author_id))
            comment_author_email = getattr(ca, "email", None) if ca else None
        except Exception:
            logger.exception("Failed to fetch comment author for comment id=%s", c.id)
            comment_author_email = None

        comments_serialized.append(
            CommentOut(
                id=c.id,
                news_id=c.news_id,
                author_id=c.author_id,
                author_email=comment_author_email,
                content=c.content,
                created_at=c.created_at.isoformat() if c.created_at else None,
            )
        )

    # fetch author email
    author_email = None
    try:
        author = await get_user_by_id(db, int(n.author_id))
        author_email = getattr(author, "email", None) if author else None
    except Exception:
        logger.exception("Failed to fetch author for news id=%s", n.id)
        author_email = None

    return NewsOut(
        id=n.id,
        author_id=n.author_id,
        author_email=author_email,
        title=n.title,
        content=n.content,
        editable=n.editable,
        created_at=n.created_at.isoformat() if n.created_at else None,
        comments=comments_serialized,
    )

# --- Новый эндпоинт: удаление новости ---
@router.delete("/{news_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_news(news_id: int, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    q = await db.execute(select(news_models.News).where(news_models.News.id == news_id))
    n = q.scalar_one_or_none()
    if not n:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="News not found")

    # Разрешено удалять только владельцу новости или админу
    if not (getattr(user, "is_admin", False) or user.id == n.author_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not allowed to delete this news")

    # Удаляем запись
    await db.delete(n)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)

# --- Редактирование комментария ---
@router.put("/{news_id}/comments/{comment_id}", response_model=CommentOut)
async def update_comment(news_id: int, comment_id: int, payload: CommentCreate, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    # Проверка существования новости (опционально — чтобы убедиться, что комментарий относится к существующей новости)
    qn = await db.execute(select(news_models.News).where(news_models.News.id == news_id))
    news_item = qn.scalar_one_or_none()
    if not news_item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="News not found")

    qc = await db.execute(select(news_models.Comment).where(news_models.Comment.id == comment_id, news_models.Comment.news_id == news_id))
    comment = qc.scalar_one_or_none()
    if not comment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Comment not found")

    # Разрешено редактировать только автору комментария или админу
    if not (getattr(user, "is_admin", False) or user.id == comment.author_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not allowed to edit this comment")

    comment.content = payload.content
    db.add(comment)
    await db.commit()
    await db.refresh(comment)

    # fetch author email for the comment
    author_email = None
    try:
        ca = await get_user_by_id(db, int(comment.author_id))
        author_email = getattr(ca, "email", None) if ca else None
    except Exception:
        logger.exception("Failed to fetch comment author for comment id=%s", comment.id)
        author_email = None

    return CommentOut(
        id=comment.id,
        news_id=comment.news_id,
        author_id=comment.author_id,
        author_email=author_email,
        content=comment.content,
        created_at=comment.created_at.isoformat() if comment.created_at else None,
    )

# --- Удаление комментария ---
@router.delete("/{news_id}/comments/{comment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_comment(news_id: int, comment_id: int, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    # Проверка существования новости (опционально)
    qn = await db.execute(select(news_models.News).where(news_models.News.id == news_id))
    news_item = qn.scalar_one_or_none()
    if not news_item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="News not found")

    qc = await db.execute(select(news_models.Comment).where(news_models.Comment.id == comment_id, news_models.Comment.news_id == news_id))
    comment = qc.scalar_one_or_none()
    if not comment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Comment not found")

    # Разрешено удалять только автору комментария или админу
    if not (getattr(user, "is_admin", False) or user.id == comment.author_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not allowed to delete this comment")

    await db.delete(comment)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)



@router.get("/{news_id}", response_model=NewsOut)
async def get_news(news_id: int, db: AsyncSession = Depends(get_db)):
    q = await db.execute(select(news_models.News).where(news_models.News.id == news_id))
    n = q.scalar_one_or_none()
    if not n:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="News not found")

    comments_serialized: List[CommentOut] = []
    for c in getattr(n, "comments", []):
        comment_author_email = None
        try:
            ca = await get_user_by_id(db, int(c.author_id))
            comment_author_email = getattr(ca, "email", None) if ca else None
        except Exception:
            logger.exception("Failed to fetch comment author for comment id=%s", c.id)
            comment_author_email = None

        comments_serialized.append(
            CommentOut(
                id=c.id,
                news_id=c.news_id,
                author_id=c.author_id,
                author_email=comment_author_email,
                content=c.content,
                created_at=c.created_at.isoformat() if c.created_at else None,
            )
        )

    # fetch author email
    author_email = None
    try:
        author = await get_user_by_id(db, int(n.author_id))
        author_email = getattr(author, "email", None) if author else None
    except Exception:
        logger.exception("Failed to fetch author for news id=%s", n.id)
        author_email = None

    return NewsOut(
        id=n.id,
        author_id=n.author_id,
        author_email=author_email,
        title=n.title,
        content=n.content,
        editable=n.editable,
        created_at=n.created_at.isoformat() if n.created_at else None,
        comments=comments_serialized,
    )


@router.post("/{news_id}/comments", status_code=status.HTTP_201_CREATED, response_model=CommentOut)
async def create_comment(news_id: int, payload: CommentCreate, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    q = await db.execute(select(news_models.News).where(news_models.News.id == news_id))
    news_item = q.scalar_one_or_none()
    if not news_item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="News not found")

    comment = news_models.Comment(news_id=news_id, author_id=user.id, content=payload.content)
    db.add(comment)
    await db.commit()
    await db.refresh(comment)

    # Use current user's email (we have `user` from dependency)
    author_email = getattr(user, "email", None)

    return CommentOut(
        id=comment.id,
        news_id=comment.news_id,
        author_id=comment.author_id,
        author_email=author_email,
        content=comment.content,
        created_at=comment.created_at.isoformat() if comment.created_at else None,
    )
