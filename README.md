# Webryxon Admin Panel

Central, mobile-first master control center for **all** Webryxon products.
First product to integrate: **Webryxon ERP** (via its existing
`/api/platform/v1/` API-key platform API).

Full architecture (folder structure, data models, API design, build order):
[`docs/ARCHITECTURE_PROPOSAL.md`](docs/ARCHITECTURE_PROPOSAL.md) — **confirmed 2026-12-11**.

## Stack

- **Frontend:** React 18 + TypeScript + MUI 6 (only UI framework) + MUI X
  (DataGrid/Charts in Products/Users/Dashboard steps) + Redux Toolkit + Vite
- **Backend:** Django 4.2 + DRF + SimpleJWT (HttpOnly refresh cookie), TOTP 2FA
- **Database:** PostgreSQL on Neon (`DATABASE_URL`, pooled, SSL)
- **Hosting:** Render (`render.yaml`: API web service, static site, cron), Gunicorn + WhiteNoise

## Build status

| Step | Scope | Status |
|---|---|---|
| 0 | Skeleton: settings split (`base/dev/prod/test`), health/ping, theme + AppShell/BottomNav/ProductSwitcher, `render.yaml` | ✅ done |
| 1 | Auth: `AdminUser`, `seed_admin`, login + lockout, cookie JWT refresh/logout, invites, password reset/change, audit of logins | ✅ done |
| 2 | 2FA: TOTP QR setup/confirm, backup codes, mandatory-2FA policy path, self disable/regenerate *(Super-Admin reset of others lands with Admin Team step)* | ✅ done |
| 3 | Products registry + ERP adapter + `sync_products`; Users (ERP tenants) mirror, bulk, CSV; design overhaul (split login brand panel, sidebar sections/user card, DataGrid + Charts dashboard) | ✅ done — ERP product seeded (`python manage.py seed_erp_product`); set the ERP `PLATFORM_ADMIN_API_KEY` on both services, then **Sync now** |
| 4 | Plans (per product) + Subscriptions lifecycle; **God mode**: full company detail on click (plan prices/limits vs usage, features, trial/renewal countdowns, every ERP user), Edit-company write-through, per-user activate/deactivate + password reset, plan Push-to-ERP, ERP platform Phase-1b endpoints (`PATCH accounts`, `users/`, `set-active`, `reset-password`, `PATCH plans`) | ✅ done — no dummy data: mirrors come only from ERP sync; Users page has **Sync from ERP**, detail has **Refresh from ERP** (Super Admin = full control, Admin = manage, Support = read-only) |
| 5 | Payments (manual ledger) + Dashboard metrics/charts | ⏳ |
| 6 | Admin Team UI, Announcements, Settings, Audit viewer | ⏳ |
| 7 | OpenAPI hardening + Render/Neon production deploy | ⏳ |

## Local development

### Backend

```zsh
cd backend
/opt/homebrew/bin/python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env.local   # dev defaults to SQLite when DATABASE_URL is empty
python manage.py migrate
python manage.py seed_admin  # needs SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD in .env.local
python manage.py runserver
```

Tests (in-memory SQLite, no Neon needed):

```zsh
cd backend
DJANGO_SETTINGS_MODULE=config.settings.test python manage.py test
```

### Frontend

```zsh
cd frontend
npm install
cp .env.example .env.local   # VITE_API_BASE_URL=http://localhost:8000/api/v1
npm run dev                  # http://localhost:5173
npm run build                # typecheck + production build
```

## First production deploy (summary — see proposal §8)

1. Create Neon database `webryxon_admin`; use the **pooled** connection string
   (`?sslmode=require`) as `DATABASE_URL` on Render.
2. Apply `render.yaml`; set every `sync: false` env var (see
   `backend/.env.example`). Generate `TOKEN_ENCRYPTION_KEY` once and back it up.
3. Deploy (build runs `collectstatic` + `migrate`). Health check: `/api/health/`.
4. Render Shell: `python manage.py seed_admin` → log in → enroll 2FA (QR).
5. Remove `SEED_ADMIN_PASSWORD` from Render env.
6. Custom domains: `admin.<domain>` → static site, `api.<domain>` → API;
   set CORS/CSRF origins to exactly `https://admin.<domain>`.
7. ERP side: ensure the ERP service has `PLATFORM_ADMIN_API_KEY` set and copy
   the same value into this service's `ERP_PLATFORM_API_KEY` (Products step).
