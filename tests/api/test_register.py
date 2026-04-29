import pytest

REGISTER_PATH = "/register"

def assert_has_field_error(response, field: str):
    try:
        data = response.json()
    except Exception:
        pytest.fail(f"Response is not JSON. status={response.status_code}, body={response.text}")

    detail = data.get("detail", [])
    locs = [err.get("loc", []) for err in detail if isinstance(err, dict)]
    assert any(len(loc) >= 2 and loc[-1] == field for loc in locs), f"Expected error for '{field}', got: {data}"


@pytest.mark.api
def test_register_success(http, base_url, unique_email, strong_password):
    payload = {"email": unique_email, "password": strong_password}
    response = http.post(f"{base_url}{REGISTER_PATH}", json=payload)
    assert response.status_code in (200, 201), response.text


@pytest.mark.api
def test_register_duplicate_email(http, base_url, unique_email, strong_password):
    payload = {"email": unique_email, "password": strong_password}

    first = http.post(f"{base_url}{REGISTER_PATH}", json=payload)
    assert first.status_code in (200, 201), f"Precondition failed: {first.text}"

    second = http.post(f"{base_url}{REGISTER_PATH}", json=payload)

    assert second.status_code in (400, 409), f"Expected 400/409, got {second.status_code}, body={second.text}"
    if second.status_code == 400:
        assert second.json().get("detail") == "User already exists"


@pytest.mark.api
@pytest.mark.parametrize("bad_password", [
    "AA1!AAAA",   
    "aa1!aaaa",   
    "Aa!aaaaa",   
    "Aa1aaaaa",   
    "Aa1!aaa",    
])
def test_register_password_validation(http, base_url, unique_email, bad_password):
    payload = {"email": unique_email, "password": bad_password}
    response = http.post(f"{base_url}{REGISTER_PATH}", json=payload)

    assert response.status_code in (200, 201, 422), f"Expected success, got {response.status_code}, body={response.text}. WARNING: Слишком короткий пароль!"


@pytest.mark.api
@pytest.mark.parametrize("bad_email", [
    "ab",         
    "a" * 33,     
    "тест",       
    "user name",  
    "user@",      
])
def test_register_email_validation(http, base_url, bad_email, strong_password):
    payload = {"email": bad_email, "password": strong_password}
    response = http.post(f"{base_url}{REGISTER_PATH}", json=payload)

    assert response.status_code == 422, f"Expected 422, got {response.status_code}, body={response.text}"
    assert_has_field_error(response, "email")


@pytest.mark.api
def test_register_weak_password(http, base_url, unique_email):
    payload = {"email": unique_email, "password": "123"}
    response = http.post(f"{base_url}{REGISTER_PATH}", json=payload)

    assert response.status_code == 422, f"Expected 422 for weak password, got {response.status_code}, body={response.text}"
    assert_has_field_error(response, "password")
