"""Demo data for local development: python -m app.seed

Creates owner@example.com / password123 with a clothing shop (/s/adwoas-closet),
a car dealer (/s/kumasi-auto-hub) and a salon that takes bookings (/s/glow-studio-osu). All products are made-up samples.

The guided tour also signs up kwesi.tour@example.com (same password) through the real sign-up page.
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
    s = Store(name=name, slug=slug, template=template, tagline=tagline, contact_email="owner@example.com",
              bookings_enabled=template == StoreTemplate.services)
    db.add(s)
    db.flush()
    db.add(StoreMember(store_id=s.id, user_id=owner.id, role=Role.owner))
    seed_store(db, s)
    db.flush()
    return s


def cat(store, slug):
    return db.scalar(select(Category).where(Category.store_id == store.id, Category.slug == slug)).id


def product(store, category, title, slug, variants, options=(), description="", attributes=None, **kw):
    return Product(store_id=store.id, category_id=cat(store, category), title=title, slug=slug,
                   status=kw.pop("status", ProductStatus.active), option_names=list(options),
                   description=description, attributes=attributes or {}, variants=variants)


sizes = ["S", "M", "L", "XL"]
threads = make_store("Adwoa's Closet", "adwoas-closet", StoreTemplate.retail, "Ankara, kente and everyday wear from Accra")
threads.delivery_info = "Rider delivery across Accra and Tema in 1–2 days. Nationwide courier to all regions in 2–5 days."
db.add_all([
    product(threads, "clothing-accessories-women", "Ankara wrap dress", "ankara-wrap-dress",
            [Variant(options={"Size": s, "Print": p}, sku=f"ANK-{p[:3].upper()}-{s}", price_pence=35000,
                     stock=6 if s != "XL" else 2) for s in sizes for p in ["Sunburst", "Indigo"]],
            options=["Size", "Print"], description="Hand-finished wax-print wrap dress, fully lined. Made in Accra."),
    product(threads, "clothing-accessories-men", "Kente-trim smock", "kente-trim-smock",
            [Variant(options={"Size": s}, sku=f"SMOCK-{s}", price_pence=48000, compare_at_pence=60000, stock=4) for s in sizes],
            options=["Size"], description="Northern-style woven smock with a kente-strip collar."),
    product(threads, "clothing-accessories-men", "Everyday cotton tee", "cotton-tee",
            [Variant(options={"Size": s, "Colour": c}, sku=f"TEE-{c[:3].upper()}-{s}", price_pence=12000, stock=10)
             for s in sizes for c in ["Black", "White"]],
            options=["Size", "Colour"], description="Heavyweight cotton T-shirt with a relaxed fit."),
    product(threads, "home-living", "Kente cushion cover", "kente-cushion-cover",
            [Variant(options={}, sku="CUSH-1", price_pence=9500, stock=15)],
            description="45 × 45 cm cover in hand-woven kente from Bonwire."),
    product(threads, "gift-cards", "Gift card", "gift-card",
            [Variant(options={"Amount": f"GH₵{a}"}, sku=f"GIFT-{a}", price_pence=a * 100, stock=999) for a in (100, 250, 500)],
            options=["Amount"], status=ProductStatus.draft),
])

motors = make_store("Kumasi Auto Hub", "kumasi-auto-hub", StoreTemplate.cars, "Clean, inspected used cars in Kumasi")
db.add_all([
    product(motors, "used-cars-saloon", "2017 Toyota Corolla LE", "2017-toyota-corolla",
            [Variant(options={}, sku="COROLLA-17", price_pence=16_500_000, stock=1, low_stock_threshold=0)],
            description="Sample listing. Home-used, full service record, DVLA registered.",
            attributes={"Make": "Toyota", "Model": "Corolla", "Year": 2017, "Mileage": "68,000 km",
                        "Fuel": "Petrol", "Gearbox": "Automatic"}),
    product(motors, "used-cars-suv", "2016 Hyundai Tucson", "2016-hyundai-tucson",
            [Variant(options={}, sku="TUCSON-16", price_pence=19_800_000, stock=1, low_stock_threshold=0)],
            description="Sample listing. Foreign-used, cleared and registered.",
            attributes={"Make": "Hyundai", "Model": "Tucson", "Year": 2016, "Mileage": "91,000 km",
                        "Fuel": "Petrol", "Gearbox": "Automatic"}),
    product(motors, "parts-accessories", "All-weather floor mats", "floor-mats",
            [Variant(options={}, sku="MATS", price_pence=45000, stock=6)]),
])

salon = make_store("Glow Studio Osu", "glow-studio-osu", StoreTemplate.services, "Hair, nails and beauty in Osu, Accra")
salon.delivery_info = "All services take place at our studio on Oxford Street, Osu. Request a time and we'll confirm it."
db.add_all([
    product(salon, "services", "Knotless braids", "knotless-braids",
            [Variant(options={"Length": l}, sku=f"BRAID-{l[:3].upper()}", price_pence=p, stock=99, low_stock_threshold=0)
             for l, p in [("Shoulder", 35000), ("Mid-back", 45000), ("Waist", 55000)]],
            options=["Length"], description="About 4–6 hours. Hair extensions included."),
    product(salon, "services", "Gel manicure", "gel-manicure",
            [Variant(options={}, sku="MANI", price_pence=15000, stock=99, low_stock_threshold=0)],
            description="Shape, cuticle care and long-lasting gel colour. About 1 hour."),
    product(salon, "packages", "Bridal glow package", "bridal-glow-package",
            [Variant(options={}, sku="BRIDAL", price_pence=250000, stock=99, low_stock_threshold=0)],
            description="Trial and wedding-day hair, make-up and nails."),
])
# The platform owner: sees every shop, buyer and seller at /platform-admin.
db.add(User(email="admin@example.com", name="Platform Admin", password_hash=hash_password("password123"), is_superadmin=True))
threads.whatsapp = salon.whatsapp = motors.whatsapp = "0241234567"
db.commit()
print("Platform admin: admin@example.com / password123  ->  /platform-admin")
print("Seeded: owner@example.com / password123  ->  /s/adwoas-closet, /s/kumasi-auto-hub, /s/glow-studio-osu")
