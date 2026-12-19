import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .db import Base, engine
from pathlib import Path

from fastapi.staticfiles import StaticFiles

from .routers import admin, auth, platform, shop

logging.basicConfig(level=logging.INFO)
Base.metadata.create_all(engine)  # creates tables on first run; see sql/schema.sql for the DDL

app = FastAPI(title="Reachora Ghana – marketplace API")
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
app.include_router(shop.directory)
app.include_router(platform.router)

UPLOADS = Path(__file__).resolve().parent.parent / "uploads"
UPLOADS.mkdir(exist_ok=True)
app.mount("/api/uploads", StaticFiles(directory=UPLOADS), name="uploads")


@app.get("/api/health")
def health():
    return {"ok": True}
