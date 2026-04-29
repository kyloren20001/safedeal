import os
import uuid
import pytest
import requests
from dotenv import load_dotenv

load_dotenv()

@pytest.fixture(scope="session")
def base_url() -> str:
    url = os.getenv("BASE_URL")
    if not url:
        raise RuntimeError("BASE_URL is not set. Put it into .env or GitLab CI variables.")
    return url.rstrip("/")

@pytest.fixture()
def http() -> requests.Session:
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s

@pytest.fixture()
def unique_email() -> str:
    return f"qa_{uuid.uuid4().hex[:10]}@example.com"

@pytest.fixture()
def strong_password() -> str:
    return "Aa1!aaaa" 
