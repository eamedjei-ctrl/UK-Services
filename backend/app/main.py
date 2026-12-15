import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .db import Base, engine
from .routers import admin, auth, shop

logging.basicConfig(level=logging.INFO)
Base.metadata.create_all(engine)  # creates tables on first run; see sql/schema.sql for the DDL

app = FastAPI(title="UK Services – commerce platform API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(shop.router)
app.include_router(shop.webhooks)


@app.get("/api/health")
def health():
    return {"ok": True}
