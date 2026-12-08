from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.account import Account, AccountSession, FamilyMembership
from app.models.family import Family
from app.schemas.family import FamilyCreate
from app.services.account import (
    COOKIE,
    account_payload,
    auth_enabled,
    current_account,
    hash_password,
    issue_session,
    token_hash,
    verify_password,
)
from app.services.family import FamilyDiscoveryConfigurationError, _validate_discovery_configuration

router = APIRouter(prefix="/auth", tags=["accounts"])
DB = Annotated[Session, Depends(get_db)]
DUMMY_PASSWORD_HASH = hash_password("unused-login-placeholder")


class Login(BaseModel):
    username: str = Field(min_length=1, max_length=120, pattern=r"^[a-zA-Z0-9_.@+-]+$")
    password: str = Field(min_length=1, max_length=256)

    @field_validator("username")
    @classmethod
    def normalize(cls, value):
        return value.lower()


class Register(Login):
    password: str = Field(min_length=8, max_length=256)
    family: FamilyCreate


@router.get("/status")
def status():
    return {"enabled": auth_enabled()}


@router.get("/me")
def me(response: Response, db: DB, account: Annotated[Account, Depends(current_account)]):
    response.headers["Cache-Control"] = "no-store"
    return account_payload(db, account)


@router.post("/login")
def login(data: Login, response: Response, db: DB):
    account = db.scalar(select(Account).where(Account.username == data.username))
    # Hash even on a missing username to avoid a fast username-existence oracle.
    stored = account.password_hash if account else DUMMY_PASSWORD_HASH
    valid = verify_password(data.password, stored)
    if account is None or not valid:
        raise HTTPException(401, "Utilizador ou palavra-passe incorretos.")
    issue_session(db, account, response)
    return account_payload(db, account)


@router.post("/register", status_code=201)
def register(data: Register, response: Response, db: DB):
    try:
        _validate_discovery_configuration(
            sources=data.family.meal_discovery_sources,
            delivery_address=data.family.delivery_address,
            restaurant_area=data.family.restaurant_area,
        )
    except FamilyDiscoveryConfigurationError as exc:
        raise HTTPException(422, str(exc)) from exc
    account = Account(username=data.username, password_hash=hash_password(data.password))
    family = Family(**data.family.model_dump())
    try:
        db.add_all([account, family])
        db.flush()
        db.add(FamilyMembership(account_id=account.id, family_id=family.id))
        db.flush()
        issue_session(db, account, response)
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Este nome de utilizador já está em uso.") from None
    return account_payload(db, account)


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, db: DB):
    session = db.get(AccountSession, token_hash(request.cookies.get(COOKIE, "")))
    if session:
        db.delete(session)
        db.commit()
    response.delete_cookie(COOKIE, path="/api")
