#app/base.py
from sqlalchemy.orm import declarative_base

Base = declarative_base()
from app.models import user
from app.models import news
from app.models import wallet
from app.models import deal
