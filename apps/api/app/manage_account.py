"""Administrator-only linking of an existing family; never exposed as an HTTP claim endpoint.

Usage: python -m app.manage_account USERNAME FAMILY_UUID (password via stdin).
Existing accounts keep their password. Family data is never rewritten.
"""

import sys
import uuid

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.account import Account, FamilyMembership
from app.models.family import Family
from app.services.account import hash_password, verify_password


def main():
    username, family_id = sys.argv[1:]
    username = username.strip().lower()
    family_id = uuid.UUID(family_id)
    password = sys.stdin.read().rstrip("\r\n")
    if not username or not password:
        raise SystemExit("Username and password via stdin are required.")
    with SessionLocal() as db:
        if db.get(Family, family_id) is None:
            raise SystemExit("Family not found; no changes made.")
        account = db.scalar(select(Account).where(Account.username == username))
        if account is not None and not verify_password(password, account.password_hash):
            raise SystemExit("Existing account password does not match; no changes made.")
        if account is None:
            account = Account(username=username, password_hash=hash_password(password))
            db.add(account)
            db.flush()
        if db.get(FamilyMembership, (account.id, family_id)) is None:
            db.add(FamilyMembership(account_id=account.id, family_id=family_id))
        db.commit()
    print("Account linked to existing family; family data unchanged.")


if __name__ == "__main__":
    main()
