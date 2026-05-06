#app/config.py
import os
import re
from typing import Dict, Any, Annotated
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import EmailStr, StringConstraints, field_validator

LOGIN_RE = re.compile(r"^[A-Za-z0-9._-]+$")
SPECIAL_RE = re.compile(r"[^\w]")

LoginStr = Annotated[
    str,
    StringConstraints(
        min_length=3,
        max_length=32,
        strip_whitespace=True,
    ),
]

PasswordStr = Annotated[
    str,
    StringConstraints(
        min_length=8,
    ),
]

class Settings(BaseSettings):
    DB_HOST: str
    DB_PORT: int
    DB_NAME: str
    DB_USER: str
    REDIS_HOST: str
    REDIS_PORT: int
    VITE_API_BASE: str
    HAWK_PROJECT_TOKEN: str
    HAWK_PROJECT_NAME: str
    PROJECT_NAME: str = "PASZI_lab_4"
    DB_PASSWORD: str
    SECRET_KEY: str
    ALGORITHM: str
    JWT_ALGORITHM: str
    FERNET_KEY: str
    ACCESS_TOKEN_EXPIRE_SECONDS: int
    REFRESH_TOKEN_EXPIRE_SECONDS: int
    SECURE_COOKIES: bool
    REDIS_URL: str = 'redis://localhost:6379/0'
    GITHUB_CLIENT_ID: str
    GITHUB_CLIENT_SECRET: str
    GITHUB_OAUTH_CALLBACK: str
    GITHUB_OAUTH_SCOPE: str
    CHAIN_RPC_URL: str = "http://localhost:8545"
    CHAIN_ID: int = 31337
    ESCROW_CONTRACT_ADDRESS: str = ""
    REGISTRATION_FIELDS: Dict[str, Any] = {
        "email": (LoginStr, True, ...),
        "password": (PasswordStr, True, ...),
        # "email": (EmailStr, True, ...),  # если нужно email — добавь
    }

    @field_validator("email", check_fields=False)
    @classmethod
    def validate_login(cls, v: str) -> str:
        if not LOGIN_RE.fullmatch(v):
            raise ValueError("email: только латиница, цифры и символы . _ -")
        return v

    @field_validator("password", check_fields=False)
    @classmethod
    def validate_password(cls, v: str) -> str:
        missing = []
        if not any(c.islower() for c in v):
            missing.append("1 строчную букву (a-z)")
        if not any(c.isupper() for c in v):
            missing.append("1 заглавную букву (A-Z)")
        if not any(c.isdigit() for c in v):
            missing.append("1 цифру (0-9)")
        if not SPECIAL_RE.search(v):
            missing.append("1 спецсимвол (например: !@#$%^&*)")

        if missing:
            raise ValueError("password: слишком слабый, добавьте " + ", ".join(missing))

        return v
    
    @property
    def DATABASE_URL(self) -> str:
        return (
            f"postgresql+asyncpg://{self.DB_USER}:{self.DB_PASSWORD}@"
            f"{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}"
        )
    model_config = SettingsConfigDict(
    env_file=os.path.abspath(
            os.path.join(os.path.dirname(__file__), "..", "..", ".env")
        ),
    extra="ignore",
    )     


settings = Settings()


def get_db_url():
    return (
        f"postgresql+asyncpg://{settings.DB_USER}:{settings.DB_PASSWORD}@"
        f"{settings.DB_HOST}:{settings.DB_PORT}/{settings.DB_NAME}"
    )

def get_auth_data():
    return {"secret_key": settings.SECRET_KEY, "algorithm": settings.ALGORITHM}
