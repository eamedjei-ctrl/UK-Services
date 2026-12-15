"""Demo data for local development: python -m app.seed

Creates owner@example.com / password123 with a clothing shop (/s/demo-threads)
and a car dealer (/s/demo-motors). All products are made-up samples.
"""
from sqlalchemy import select

from .auth import hash_password
from .db import Base, SessionLocal, engine
from .models import Category, Product, ProductStatus, Role, Store, StoreMember, StoreTemplate, User, Variant
from .services import seed_store

Base.metadata.create_all(engine)
db = SessionLocal()

if db.scalar(select(User).where(User.email == "owner@example.com")):
    print("Already seeded")
    raise SystemExit

owner = User(email="owner@example.com", name="Demo Owner", password_hash=hash_password("password123"))
db.add(owner)
db.flush()


def make_store(name, slug, template, tagline):
    s = Store(name=name, slug=slug, template=template, tagline=tagline, contact_email="owner@example.com")
    db.add(s)
    db.flush()
    db.add(StoreMember(store_id=s.id, user_id=owner.id, role=Role.owner))
    seed_store(db, s)
    db.flush()
    return s


def cat(store, slug):
    return db.scalar(select(Category).where(Category.store_id == store.id, Category.slug == slug)).id


threads = make_store("Demo Threads", "demo-threads", StoreTemplate.retail, "Everyday clothing, made to last")
sizes = ["S", "M", "L", "XL"]
db.add_all([
    Product(store_id=threads.id, category_id=cat(threads, "clothing-accessories-men"), title="Organic cotton tee",
            slug="organic-cotton-tee", status=ProductStatus.active, option_names=["Size", "Colour"],
            description="Heavyweight organic cotton T-shirt with a relaxed fit.",
            variants=[Variant(options={"Size": s, "Colour": c}, sku=f"TEE-{c[:3].upper()}-{s}", price_pence=2200,
                              stock=8 if s != "XL" else 2) for s in sizes for c in ["Navy", "White"]]),
    Product(store_id=threads.id, category_id=cat(threads, "clothing-accessories-women"), title="Wool blend coat",
            slug="wool-blend-coat", status=ProductStatus.active, option_names=["Size"],
            description="Single-breasted coat in a warm wool blend.",
            variants=[Variant(options={"Size": s}, sku=f"COAT-{s}", price_pence=9500, compare_at_pence=12900,
                              stock=4) for s in sizes]),
    Product(store_id=threads.id, category_id=cat(threads, "home-living"), title="Linen cushion cover",
            slug="linen-cushion-cover", status=ProductStatus.active, option_names=[],
            description="45 × 45 cm stonewashed linen cover.",
            variants=[Variant(options={}, sku="CUSH-1", price_pence=1800, stock=15)]),
    Product(store_id=threads.id, category_id=cat(threads, "gift-cards"), title="Gift card",
            slug="gift-card", status=ProductStatus.draft, option_names=["Amount"],
            variants=[Variant(options={"Amount": f"£{a}"}, sku=f"GIFT-{a}", price_pence=a * 100, stock=999)
                      for a in (25, 50, 100)]),
])

motors = make_store("Demo Motors", "demo-motors", StoreTemplate.cars, "Quality used cars, inspected and warrantied")
db.add_all([
    Product(store_id=motors.id, category_id=cat(motors, "used-cars-hatchback"), title="2019 Ford Focus 1.0 EcoBoost Titanium",
            slug="2019-ford-focus", status=ProductStatus.active,
            description="Sample listing. Full service history, 12 months' MOT.",
            attributes={"Make": "Ford", "Model": "Focus", "Year": 2019, "Mileage": "42,000", "Fuel": "Petrol",
                        "Gearbox": "Manual"},
            variants=[Variant(options={}, sku="FOCUS-19", price_pence=1_149_500, stock=1, low_stock_threshold=0)]),
    Product(store_id=motors.id, category_id=cat(motors, "parts-accessories"), title="All-weather floor mats",
            slug="floor-mats", status=ProductStatus.active,
            variants=[Variant(options={}, sku="MATS", price_pence=3999, stock=1)]),
])
db.commit()
print("Seeded: owner@example.com / password123  ->  /s/demo-threads, /s/demo-motors")
