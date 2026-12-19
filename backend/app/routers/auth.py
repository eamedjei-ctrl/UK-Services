from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import create_token, current_user, hash_password, store_member, verify_password
from ..db import get_db
from ..models import Role, Store, StoreMember, StoreTemplate, User
from ..schemas import LoginIn, MyStore, StoreCreate, StoreOut, Token, UserCreate, UserOut
from ..services import seed_store

router = APIRouter(prefix="/api", tags=["platform"])

RESERVED_SLUGS = {"admin", "api", "www", "app", "login", "signup", "stores", "help"}


@router.post("/auth/register", response_model=Token)
def register(data: UserCreate, db: Session = Depends(get_db)):
    email = data.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(400, "An account with this email already exists")
    user = User(email=email, name=data.name, password_hash=hash_password(data.password))
    db.add(user)
    db.commit()
    return Token(access_token=create_token(user.id))


@router.post("/auth/login", response_model=Token)
def login(data: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Incorrect email or password")
    return Token(access_token=create_token(user.id))


@router.get("/auth/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user


@router.get("/stores", response_model=list[MyStore])
def my_stores(user: User = Depends(current_user), db: Session = Depends(get_db)):
    members = db.scalars(select(StoreMember).where(StoreMember.user_id == user.id)).all()
    return [MyStore(store=m.store, role=m.role) for m in members]


@router.post("/stores", response_model=StoreOut, status_code=201)
def create_store(data: StoreCreate, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if data.slug in RESERVED_SLUGS or db.scalar(select(Store).where(Store.slug == data.slug)):
        raise HTTPException(400, "That store address is taken")
    store = Store(name=data.name, slug=data.slug, template=data.template, contact_email=user.email,
                  bookings_enabled=data.template == StoreTemplate.services)
    db.add(store)
    db.flush()
    db.add(StoreMember(store_id=store.id, user_id=user.id, role=Role.owner))
    seed_store(db, store)
    db.commit()
    return store


@router.get("/stores/{store_id}", response_model=StoreOut)
def get_store(store: Store = Depends(store_member)):
    return store
