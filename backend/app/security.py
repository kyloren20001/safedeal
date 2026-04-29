# app/security.py
from passlib.context import CryptContext
from datetime import datetime, timedelta
import jwt
from app.config import settings
from typing import Dict, Any, Tuple
from sqlalchemy.types import TypeDecorator, String
from cryptography.fernet import Fernet, InvalidToken
import hashlib
import asyncio
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
import uuid

# Используем argon2 
pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")

def _normalize_password(password: Any) -> str:
    if hasattr(password, "get_secret_value"):
        try:
            password = password.get_secret_value()
        except Exception:
            password = str(password)
    if not isinstance(password, str):
        password = str(password)
    b = password.encode("utf-8", errors="ignore")
    if len(b) > 72:
        return hashlib.sha256(b).hexdigest()
    return password

def hash_password(password: Any) -> str:
    password = _normalize_password(password)
    return pwd_context.hash(password)

def verify_password(plain: Any, hashed: str) -> bool:
    plain = _normalize_password(plain)
    return pwd_context.verify(plain, hashed)


# --- JWT helpers: create_token (generic), create_access_token (compat), decode_token, helpers ---
def _now() -> datetime:
    return datetime.now()

def create_token(subject: str, expires_seconds: int, token_type: str = "access") -> Tuple[str, str, datetime]:
    """
    Возвращает (token_str, jti, expire_datetime)
    payload: sub, exp, jti, type
    """
    jti = str(uuid.uuid4())
    exp = _now() + timedelta(seconds=int(expires_seconds))
    payload = {
        "sub": str(subject),
        "exp": int(exp.timestamp()),
        "jti": jti,
        "type": token_type
    }
    token = jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return token, jti, exp

# совместимость: ранее использовали create_access_token(subject, expires_delta minutes)
def create_access_token(subject: str, expires_delta: int = None) -> str:
    expires_seconds = expires_delta if expires_delta is not None else int(settings.ACCESS_TOKEN_EXPIRE_SECONDS)
    token, jti, exp = create_token(subject, expires_seconds, token_type="access")
    return token

def create_refresh_token(subject: str, expires_seconds: int | None = None) -> Tuple[str, str, datetime]:
    expires_seconds = int(expires_seconds if expires_seconds is not None else settings.REFRESH_TOKEN_EXPIRE_SECONDS)
    return create_token(subject, expires_seconds, token_type="refresh")

def decode_token(token: str, verify_exp: bool = True) -> Dict:
    options = {"verify_exp": verify_exp}
    return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM], options=options)

def get_payload_jti(payload: Dict) -> str | None:
    return payload.get("jti")

def get_payload_sub(payload: Dict) -> str | None:
    return payload.get("sub")


# Fernet / EncryptedString (оставил как было)
key = settings.FERNET_KEY
cipher = Fernet(key)

class EncryptedString(TypeDecorator):
    impl = String
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is not None:
            return cipher.encrypt(value.encode()).decode()
        return value

    def process_result_value(self, value, dialect):
        if value is not None:
            return cipher.decrypt(value.encode()).decode()
        return value
