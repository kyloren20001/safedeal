#app/dynamic.py
from pydantic import create_model, BaseModel, EmailStr, Field
from app.config import settings
from typing import Any, Dict

def build_registration_schema():
    fields = {}
    for name, (typ, required, default) in settings.REGISTRATION_FIELDS.items():
        pyd_type = typ
        if name == "email":
            pyd_type = EmailStr
        if required:
            fields[name] = (pyd_type, default)
        else:
            fields[name] = (pyd_type, default)
    model = create_model("RegistrationSchema", **fields)
    return model

RegistrationSchema = build_registration_schema()

class UserOut(BaseModel):
    id: int
    email: EmailStr
    first_name: str | None = None
    last_name: str | None = None

    class Config:
        orm_mode = True
