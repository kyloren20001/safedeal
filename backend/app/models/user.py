# app/models/user.py
from sqlalchemy import Column, Integer, String, Boolean, DateTime, func
from app.base import Base
from app.security import EncryptedString

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=True)
    first_name = Column(EncryptedString(255), nullable=True)
    last_name = Column(EncryptedString(255), nullable=True)
    phone_number = Column(EncryptedString(255), nullable=True)
    position = Column(EncryptedString(255), nullable=True)
    company = Column(EncryptedString(255), nullable=True)
    hashed_password = Column(String(255), nullable=True)
    is_admin = Column(Boolean, default=False)
    is_verified = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    auth_token = Column(String(255), nullable=True)

    # Дополнительные поля можно добавить путем наследования или расширения модели:
    # class ExtendedUser(User):
    #     __tablename__ = "extended_users"
    #     favorite_color = Column(String(64), nullable=True)
