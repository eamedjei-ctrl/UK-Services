from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import Role, Store, StoreMember, User

oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


def hash_password(p: str) -> str:
    return bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()


def verify_password(p: str, h: str) -> bool:
    return bcrypt.checkpw(p.encode(), h.encode())


def create_token(user_id: int) -> str:
    exp = datetime.now(timezone.utc) + timedelta(minutes=settings.jwt_expire_minutes)
    return jwt.encode({"sub": str(user_id), "exp": exp}, settings.jwt_secret, algorithm="HS256")


def current_user(token: str = Depends(oauth2), db: Session = Depends(get_db)) -> User:
    try:
        user_id = int(jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired session")
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User not found")
    return user


def store_member(store_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> Store:
    """Admin routes: the caller must belong to the store in the path."""
    member = db.scalar(
        select(StoreMember).where(StoreMember.store_id == store_id, StoreMember.user_id == user.id)
    )
    if not member:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Store not found")
    return member.store


def store_owner(store_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> Store:
    member = db.scalar(
        select(StoreMember).where(StoreMember.store_id == store_id, StoreMember.user_id == user.id)
    )
    if not member:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Store not found")
    if member.role != Role.owner:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the store owner can do this")
    return member.store
