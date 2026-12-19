# Reachora Ghana: marketplace platform

A software-as-a-service marketplace for Ghana: any business, from a clothing shop to a car dealer to a salon, can sign up, list its products or services (priced in cedis), take orders and bookings, and run it all from an admin dashboard.

- **Frontend:** React 19 + TypeScript (Vite), React Router
- **Backend:** Python, FastAPI, SQLAlchemy 2
- **Database:** PostgreSQL (DDL in [backend/sql/schema.sql](backend/sql/schema.sql))
- **Payments:** Stripe Checkout (still set up for GBP; Ghana payments such as mobile money are not built yet)

## What's in it

| Area | URL | What it does |
|---|---|---|
| Platform | `/`, `/signup`, `/stores` | Business owners create an account and one or more stores. A store starts from a template (shop, car dealer, services) that sets its starting categories and delivery options. |
| Storefront | `/s/<store>` | Categories and subcategories (only stocked ones show), search, filters (price, size, colour and other options, in stock), product pages with photos, options, stock, delivery estimates and returns info, a basket, guest checkout that asks only for what's needed, order tracking, returns and contact. Works on mobile. |
| Admin | `/admin/<id>` | **Overview** (orders to fulfil, flagged orders, low stock, open issues), **Orders** (pick list → packed → shipped or ready to collect → delivered, tracking numbers, flags, cancel with refund, messages to the customer), **Products** (variants, draft/preview/publish, categories), **Inventory**, **Customers**, **Promotions** (discount codes), **Returns & support**, **Reports** (revenue, best sellers, refunds, abandoned checkouts, unresolved orders), **Settings** (store details, policies, delivery options). |

### Order lifecycle

```
pending_payment ─► paid ─► picking ─► packed ─► shipped ──────────► delivered
       │            │         │                └► ready_for_pickup ─┘
       └────────────┴─────────┴──► cancelled (refunds and restocks if paid)
delivered ─► return requested ─► approved ─► received (optional restock) ─► refunded
```

Stock is taken off when payment is confirmed. Oversold orders are flagged automatically. Each customer-facing step is recorded as an order event and logged as a notification (see "Not yet done").

## Run it locally

You need Python 3.12+, Node 20+, and PostgreSQL 15+ (either `docker compose up -d db` or a local install).

```bash
# 1. Database
docker compose up -d db                 # or: createdb ukservices  (and set DATABASE_URL)

# 2. Backend  →  http://localhost:8000/docs
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env                    # edit as needed
python -m app.seed                      # demo data: owner@example.com / password123
uvicorn app.main:app --reload

# 3. Frontend  →  http://localhost:5173
cd frontend
npm install
npm run dev
```

Try these:
- http://localhost:5173/s/adwoas-closet (sample clothing shop)
- http://localhost:5173/s/kumasi-auto-hub (sample car dealer)
- http://localhost:5173/s/glow-studio-osu (sample salon that takes bookings)
- http://localhost:5173/login, then sign in as `owner@example.com` / `password123` to open the dashboard

**Dev mode:** when `STRIPE_SECRET_KEY` is empty, checkout skips payment and marks orders as paid straight away, so you can test the whole flow. To take real payments, add your Stripe keys and point a webhook at `POST /api/stripe/webhook` (events: `checkout.session.completed`, `checkout.session.expired`).

### SQL

- [backend/sql/schema.sql](backend/sql/schema.sql) is the full PostgreSQL schema (tables, keys, indexes). It's generated from the models, so regenerate it after changing them: `python -m scripts.dump_schema`.
- The app creates missing tables on startup. Before going live, switch to Alembic migrations so schema changes are versioned.

## Project layout

```
backend/app/
  models.py         tables (Store, Category, Product, Variant, Order, ReturnRequest, …)
  schemas.py        request/response shapes
  services.py       business rules: pricing, stock, order transitions, refunds, store templates
  routers/auth.py   sign-up, login, create/list stores
  routers/admin.py  /api/admin/{store_id}/…  (membership required)
  routers/shop.py   /api/shop/{slug}/…       (public storefront, checkout, Stripe webhook)
frontend/src/
  platform/         landing, auth, store list, create store
  admin/            dashboard pages
  shop/             storefront pages
```

## Not yet done (suggested next steps)

1. **Email/SMS sending.** Notifications are logged in `services.add_event`. Connect Postmark, SendGrid or Twilio there.
2. **Image uploads.** Products take image URLs for now. Add S3 or Cloudflare R2 uploads.
3. **Stripe Connect onboarding.** The checkout already routes payouts when `store.stripe_account_id` is set. Add the onboarding flow in Settings.
4. **Platform billing.** Subscription plans for the businesses using the platform.
5. **Custom domains / subdomains** (`shop.example.co.uk`) in place of `/s/<store>`.
6. **Staff invites and roles.** The data model supports owner and staff, but there's no invite screen yet.
7. **Alembic migrations, automated tests, rate limiting, and production deployment.**
