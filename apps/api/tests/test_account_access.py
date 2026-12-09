from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.core.config import settings
from app.db.session import get_db
from app.main import app
from app.models.account import Account, AccountSession, FamilyMembership
from app.models.family import Family
from app.models.person import Person
from app.services.account import hash_password, verify_password


@pytest.fixture
def client(db_session, monkeypatch):
    monkeypatch.setattr(settings, "nutriflow_auth_enabled", True)

    def override():
        yield db_session

    app.dependency_overrides[get_db] = override
    try:
        with TestClient(app) as client:
            yield client
    finally:
        app.dependency_overrides.clear()


def register(client, username="ana"):
    return client.post(
        "/api/auth/register",
        json={
            "username": username,
            "password": "testing-password",
            "family": {"name": "Família de " + username},
        },
    )


def test_registration_login_logout_and_duplicate_are_atomic(client, db_session):
    response = register(client)
    assert response.status_code == 201
    family = response.json()["families"][0]
    assert client.get("/api/auth/me").json()["username"] == "ana"
    assert client.get(f"/api/families/{family['id']}").status_code == 200
    assert "HttpOnly" in response.headers["set-cookie"]
    assert "SameSite=strict" in response.headers["set-cookie"]
    assert register(client).status_code == 409
    assert db_session.scalar(select(func.count()).select_from(Family)) == 1
    token = client.cookies.get("nutriflow_session")
    assert client.post("/api/auth/logout").status_code == 204
    assert client.get("/api/auth/me").status_code == 401
    client.cookies.set("nutriflow_session", token)
    assert client.get(f"/api/families/{family['id']}").status_code == 401
    assert (
        client.post("/api/auth/login", json={"username": "ANA", "password": "wrong"}).status_code
        == 401
    )
    response = client.post(
        "/api/auth/login", json={"username": "ANA", "password": "testing-password"}
    )
    assert response.status_code == 200
    assert response.json()["families"] == [family]


def test_account_cannot_read_other_family_or_person(client, db_session):
    own = register(client).json()["families"][0]
    foreign = Family(name="Outra família")
    person = Person(family=foreign, first_name="Privado", timezone="Europe/Lisbon")
    db_session.add(foreign)
    db_session.commit()
    for path in [
        f"/api/families/{foreign.id}",
        f"/api/families/{foreign.id}/dashboard",
        f"/api/persons/{person.id}",
        f"/api/families/{own['id']}/persons/{person.id}/conditions",
    ]:
        assert client.get(path).status_code == 404
    assert (
        client.patch(f"/api/persons/{person.id}", json={"first_name": "Changed"}).status_code == 404
    )
    assert client.get("/api/auth/me").json()["families"] == [own]


def test_create_second_family_is_attached_to_current_account(client, db_session):
    register(client)
    response = client.post("/api/families", json={"name": "Segunda casa"})
    assert response.status_code == 201
    assert len(client.get("/api/auth/me").json()["families"]) == 2
    assert db_session.scalar(select(func.count()).select_from(FamilyMembership)) == 2


def test_expired_session_and_csrf_are_rejected(client, db_session):
    register(client)
    assert (
        client.post("/api/auth/logout", headers={"Origin": "https://evil.example"}).status_code
        == 403
    )
    assert (
        client.post(
            "/api/auth/register", headers={"Sec-Fetch-Site": "cross-site"}, json={}
        ).status_code
        == 403
    )
    session = db_session.scalar(select(AccountSession))
    session.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db_session.commit()
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/families/not-a-uuid").status_code == 401


def test_passwords_are_salted_and_never_stored_as_plaintext(client, db_session):
    register(client)
    account = db_session.scalar(select(Account))
    assert "testing-password" not in account.password_hash
    assert verify_password("testing-password", account.password_hash)
    assert not verify_password("incorrect", account.password_hash)
    assert hash_password("testing-password") != account.password_hash


def test_production_always_requires_accounts_and_secure_cookies(client, monkeypatch):
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "nutriflow_auth_enabled", False)
    assert client.get("/api/auth/status").json() == {"enabled": True}
    assert client.get("/api/families/11111111-1111-4111-8111-111111111111").status_code == 401
    response = register(client)
    assert response.status_code == 201
    assert "Secure" in response.headers["set-cookie"]


def test_anonymous_account_cannot_create_or_modify_family(client, db_session):
    response = client.post("/api/families", json={"name": "Unauthorized"})
    assert response.status_code == 401
    assert db_session.scalar(select(func.count()).select_from(Family)) == 0


def test_forged_session_cookie_is_rejected(client):
    register(client)
    client.cookies.clear()
    client.cookies.set("nutriflow_session", "forged-session-token")
    assert client.get("/api/auth/me").status_code == 401


def test_second_account_cannot_claim_first_accounts_family(client):
    family = register(client, "first").json()["families"][0]
    assert client.post("/api/auth/logout").status_code == 204
    second = register(client, "second").json()
    assert second["families"] != [family]
    assert client.get(f"/api/families/{family['id']}").status_code == 404
    assert client.patch(f"/api/families/{family['id']}", json={"name": "Taken"}).status_code == 404
    assert "password" not in client.get("/api/auth/me").text


def test_cross_origin_login_is_rejected(client):
    register(client)
    response = client.post(
        "/api/auth/login",
        headers={"Origin": "https://different.example"},
        json={"username": "ana", "password": "testing-password"},
    )
    assert response.status_code == 403
