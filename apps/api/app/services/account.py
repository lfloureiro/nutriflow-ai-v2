"""Password hashing and server-side, revocable cookie sessions."""

import hashlib
import hmac
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.models.account import Account, AccountSession, FamilyMembership
from app.models.person import Person
from app.models.recommendation_feedback import MealRecommendationOption, MealRecommendationRun

COOKIE = "nutriflow_session"


def auth_enabled():
    return settings.app_env == "production" or settings.nutriflow_auth_enabled


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    value = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1)
    return f"scrypt${salt}${value.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algorithm, salt, value = stored.split("$")
        if algorithm != "scrypt":
            return False
        result = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1)
        return hmac.compare_digest(result.hex(), value)
    except (ValueError, TypeError):
        return False


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def current_account(request: Request, db: Annotated[Session, Depends(get_db)]) -> Account:
    session = db.get(AccountSession, token_hash(request.cookies.get(COOKIE, "")))
    if session is None or session.expires_at.replace(tzinfo=UTC) <= datetime.now(UTC):
        raise HTTPException(401, "Inicia sessão para continuar.")
    account = db.get(Account, session.account_id)
    if account is None:
        raise HTTPException(401, "Sessão inválida.")
    return account


def issue_session(db: Session, account: Account, response: Response):
    token = secrets.token_urlsafe(32)
    db.add(
        AccountSession(
            token_hash=token_hash(token),
            account_id=account.id,
            expires_at=datetime.now(UTC) + timedelta(days=7),
        )
    )
    db.commit()
    response.set_cookie(
        COOKIE,
        token,
        max_age=604800,
        httponly=True,
        secure=settings.app_env == "production",
        samesite="strict",
        path="/api",
    )
    response.headers["Cache-Control"] = "no-store"


def same_origin(request: Request):
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    origin = request.headers.get("origin")
    # Browser writes must come from this site; JSON-only auth endpoints also reject form CSRF.
    if origin:
        from urllib.parse import urlsplit

        if urlsplit(origin).netloc != request.headers.get("host"):
            raise HTTPException(403, "Origem não autorizada.")
    if request.headers.get("sec-fetch-site") == "cross-site":
        raise HTTPException(403, "Origem não autorizada.")


def enforce_account_access(request: Request, db: Annotated[Session, Depends(get_db)]):
    if not auth_enabled() or request.url.path == "/api/health":
        return
    same_origin(request)
    if request.url.path.startswith("/api/auth/"):
        return
    account = current_account(request, db)
    params = request.path_params
    family_id = params.get("family_id")
    person_id = params.get("person_id")
    if params.get("option_id"):
        try:
            option = db.get(MealRecommendationOption, uuid.UUID(str(params["option_id"])))
        except ValueError:
            raise HTTPException(404, "Recomendação não encontrada.") from None
        run = db.get(MealRecommendationRun, option.recommendation_run_id) if option else None
        person_id = run.person_id if run else None
        if not person_id:
            raise HTTPException(404, "Recomendação não encontrada.")
    if person_id:
        try:
            person = db.get(Person, uuid.UUID(str(person_id)))
        except ValueError:
            raise HTTPException(404, "Pessoa não encontrada.") from None
        if person is None or (family_id and str(person.family_id) != str(family_id)):
            raise HTTPException(404, "Pessoa não encontrada.")
        family_id = person.family_id
    if family_id:
        try:
            membership = db.get(FamilyMembership, (account.id, uuid.UUID(str(family_id))))
        except ValueError:
            membership = None
        if membership is None:
            raise HTTPException(404, "Família não encontrada nesta conta.")
    elif request.url.path != "/api/families" or request.method != "POST":
        # Fail closed when new resource routes are added without an ownership resolver.
        raise HTTPException(403, "Recurso sem autorização de acesso.")


def account_payload(db: Session, account: Account):
    from app.models.family import Family

    families = db.scalars(
        select(Family)
        .join(FamilyMembership, FamilyMembership.family_id == Family.id)
        .where(FamilyMembership.account_id == account.id)
        .order_by(Family.name)
    ).all()
    return {
        "username": account.username,
        "families": [{"id": str(f.id), "name": f.name} for f in families],
    }
