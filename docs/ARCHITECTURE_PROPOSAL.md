# Webryxon Admin Panel — Architecture Proposal

**Status:** ✅ Confirmed by user 2026-12-11 (Q1 hybrid mirror, Q2 existing ERP APIs first, Q3 HttpOnly cookie, Q4 manual payments, Q5 approve). Steps 0–2 built and verified (43 backend tests, frontend typecheck+build, live smoke).
**Repo:** `Webryxon-Admin/` (monorepo, empty except this proposal)
**First product:** Webryxon ERP (`../Webryxon ERP/`) — inspected 2026-12-11, patterns below are reused, not reinvented.

---

## 1. What already exists in the ERP (evidence — reuse this)

| Area | ERP today (path) | Admin Panel reuse |
|---|---|---|
| Backend stack | Django 4.2, DRF, SimpleJWT (access 30m / refresh 14d, rotate + blacklist), django-filter — `backend/requirements.txt`, `backend/config/settings/base.py` | Same versions/settings split (`base/dev/prod`), same JWT lifetimes |
| DB config | `build_postgres_config()` parses `DATABASE_URL`, `CONN_MAX_AGE=60`, `CONN_HEALTH_CHECKS=True`, Neon pooled + `sslmode=require` — `config/settings/base.py:build_postgres_config` | Port verbatim |
| Pagination / filters | `StandardPagination` page_size 25, max 200; filter/search/ordering backends — `apps/core/pagination.py` | Port verbatim (DataGrid server-side mode maps onto it) |
| Base models | `TimestampedModel`, `TenantModel` — `apps/core/models.py` | Port `TimestampedModel`; no tenant scoping in Admin (global) |
| Prod hardening | WhiteNoise `CompressedManifestStaticFilesStorage`, `SECURE_SSL_REDIRECT`, HSTS, secure cookies, `RENDER_EXTERNAL_HOSTNAME` in ALLOWED_HOSTS — `config/settings/prod.py` | Port verbatim |
| Health/wake | `GET /api/ping/` (no DB), `GET /api/health/` (`SELECT 1`, 503 when down) — `apps/core/views.py`, `config/urls.py` | Port verbatim (Render health-check + free-tier keep-alive) |
| **Platform API (key integration)** | `/api/platform/v1/` — API-key auth `X-Platform-Api-Key`/`Bearer`, `hmac.compare_digest`, throttle `120/min`, audit `PlatformApiAuditLog` — `apps/business/urls_platform.py`, `views_platform.py`, `PlatformApiKeyAuthentication` | **This is the ERP adapter contract. The panel consumes it; it does not talk to ERP tables directly.** |
| Platform endpoints | `GET accounts/` (returns `{count, accounts[], plans[]}`), `GET accounts/<id>/`, `POST accounts/<id>/change-plan/`, `.../change-industry/`, `.../extend-trial/`, `.../set-renewal/`, `.../suspend/`, `.../reactivate/`, `GET plan-requests/`, `POST plan-requests/<id>/mark-handled/` | Adapter wraps each 1:1 (see §5.3) |
| Platform account shape | `{id, name, industry_profile(_code), industry_subtype, owner_name/email/phone, created_at, is_onboarded, usage{}, subscription{}}` — `_serialize_platform_account()` | Defines Admin `Tenant`/`Subscription` mirror fields |
| ERP domain models | `Business` (tenant), `User` (email login, `business` FK, role `admin/staff`, `is_account_owner`, `custom_permissions` JSON, `display_preferences`), `Plan` (`code` unique, nullable `monthly_price/yearly_price`, `limits` JSON, `highlights` JSON), `PlanFeature` (unique `plan+feature_key`, category/label/value_label/tooltip), `AccountSubscription` (`trial/active/trial_expired/suspended`, trial/plan/renewal dates), `PlanRequest`, `Invitation` (`token_hash` unique, 48h), immutable `AuditLog` — `apps/business/models.py`, `apps/accounts/models.py` | Mirror shapes in Admin DB (per-Product, not per-Business) |
| ERP plans | `starter/business/pro`, 7-day Pro trial, seeded by `ensure_default_plans()` in `apps/business/plans.py`; **prices currently `None` ("Contact us")** | Admin mirrors plans from platform API; MRR stays ₹0 until prices/payments are entered in Admin |
| Frontend stack | React 18 **JSX** (not TS), MUI 6.1.6, Redux Toolkit, react-router-dom 6, axios, Vite 5 + PWA — `frontend/package.json` | Same stack **ported to TypeScript** per spec; add `@mui/x-data-grid`, `@mui/x-charts` (ERP does not use MUI X yet) |
| Theme | `createAppTheme({mode, density, radius, ...})` factory, primary `#1F665A` light / `#3FA493` dark, touch targets ≥44px on mobile — `frontend/src/theme/theme.js` | Port factory to `theme.ts`; keep light/dark/system, drop text/icon-scale prefs in v1 |
| Layout | `AppShell` (sticky desktop AppBar), `DesktopSidebar` (collapsible `DRAWER_WIDTH`/collapsed), `BottomNav` (mobile, 4 primary + More), `MoreDrawer` — `frontend/src/components/layout/` | Port all three; make AppBar sticky at all breakpoints (spec) |
| Lists/states | `ResponsiveListTable` (cards `<md`, table `≥md`, `renderMobileCard`), `StateViews` (`LoadingView` 300ms-delayed, `EmptyStateView`, `ErrorStateView`, `StaleRefreshNotice`), `ConfirmDeleteDialog` provider, `NotificationStack`+`uiSlice.showSnackbar` — `frontend/src/components/common/` | Port; wrap MUI X DataGrid with the same card-on-mobile pattern |
| Auth client | `services/api.js`: axios + refresh-queue interceptor + Render cold-start retry (60s timeout, 502/503/504 backoff); tokens in localStorage (`webryxon_tokens`) | Port retry/queue; **deviate on storage** — refresh in HttpOnly cookie (see §6, decision Q3) |
| Routing guards | `ProtectedRoute`, `RoleGuard(moduleKey)`, lazy routes, `config/navigation.ts` items `{key,label,path,icon(Outlined),roles[],mobilePrimary}` | Port to TS; guard by Admin role |
| Deploy | `render.yaml`: backend web service (`rootDir: backend`, `build.sh` = pip+collectstatic+migrate, gunicorn 2 workers/120s, health `/api/health/`), frontend static (`npm ci && npm run build`, `dist`, rewrite `/*→/index.html`) | Same blueprint shape + one Cron Job for sync (see §8) |

### Gaps in the ERP platform API (matters for "Users: add/edit/reset password")

Not exposed today: create/edit ERP company or ERP user, reset an ERP user's
password, suspend/activate an individual ERP user (only whole-account
suspend), Plan CRUD (plans are code-seeded in ERP), payments/invoices, login
history, server-side pagination (list returns all rows, filters in Python).

**v1 consequence:** Panel "Users" = ERP tenants (Business + owner) read from
the mirror, managed via the existing suspend/change-plan/extend-trial/
set-renewal/reactivate actions. True ERP-user CRUD needs a small ERP-side
extension (new platform endpoints) — proposed as Phase 1b in the ERP repo,
not hidden inside the panel. See decision Q2.

---

## 2. Architecture decision: hybrid mirror + write-through adapter

```
┌──────────────────────── Admin Panel (this repo) ────────────────────────┐
│ Frontend (Render static, admin.<domain>)                                │
│   MUI TS SPA ──JWT──▶ Django API  /api/v1/                              │
│                          │        ▲ read (mirror, fast, dashboard OK)  │
│                          ▼        │                                     │
│                     Neon DB `webryxon_admin`                            │
│                     AdminUser·Product·Plan·Tenant·Subscription·         │
│                     Payment·AuditLog·Announcement·Settings              │
│                          │                                              │
│                     ProductAdapter (ERPAdapter)                         │
│                     ── X-Platform-Api-Key ──▶ ERP /api/platform/v1/    │
└──────────────────────────────────────────────┬──────────────────────────┘
                                               ▼
                                   Webryxon ERP (existing service)
                                   Business·User·Plan·AccountSubscription
```

- **Admin DB is the system of record for:** admin accounts/auth/2FA, audit,
  product registry, payments (ERP has none), announcements/settings.
- **ERP remains source of truth for:** tenants, ERP users, subscription
  state, plan features. Admin **mirrors** them (`Tenant`, `Subscription`,
  `Plan`, `PlanFeature` with `product` FK + `external_id` + raw snapshot),
  synced on demand (`POST products/<id>/sync/`) and by a daily Render Cron
  Job (`sync_products` management command). Writes go **through the adapter
  to ERP first**, then the mirror row is refreshed — never write mirror-only
  for ERP-owned state, so the two cannot silently diverge.
- **New product later =** new `Product` row + new adapter class implementing
  the same protocol (`list_tenants, get_tenant, change_plan, extend_trial,
  set_renewal, suspend, reactivate, list_plans, health_check`). Panel UI,
  RBAC, payments and audit are product-agnostic (`?product=<slug>`, omitted
  = All Products in the top-bar switcher).

Alternatives rejected: live-proxy-only (dashboard/MRR/CSV/pagination would
need N live ERP calls and break when ERP sleeps; ERP list is unpaginated),
Admin-DB-authoritative duplicate (two writers for subscription state).

---

## 3. Monorepo folder structure

```
Webryxon-Admin/
├── README.md                     # setup + first-deploy checklist (§8)
├── render.yaml                   # api web service + static site + cron job
├── docs/
│   ├── ARCHITECTURE_PROPOSAL.md  # this file
│   └── API.md                    # generated/derived endpoint list (M7)
├── frontend/                     # Vite + React 18 + TS + MUI 6 + Redux Toolkit
│   ├── index.html  vite.config.ts  tsconfig.json  package.json
│   ├── .env.example              # VITE_API_BASE_URL only
│   └── src/
│       ├── main.tsx  App.tsx     # ThemeProvider, router, snackbar, confirm provider (port App.jsx)
│       ├── theme/theme.ts        # port of ERP theme.js factory (light/dark/system)
│       ├── app/                  # store.ts, uiSlice.ts (themeMode, sidebar, snackbar — port)
│       ├── services/api.ts       # axios, cookie refresh queue, cold-start retry (port api.js)
│       ├── config/navigation.ts  # nav items {key,label,path,icon,roles,mobilePrimary} (port)
│       ├── routes/               # AppRouter.tsx, ProtectedRoute.tsx, RoleGuard.tsx (port)
│       ├── components/
│       │   ├── layout/           # AppShell, DesktopSidebar, BottomNav, MoreDrawer, ProductSwitcher, ThemeMenu
│       │   ├── common/           # StateViews, ConfirmDialog, ResponsiveDialog, StatusChip,
│       │   │                     # PageHeader, FormDialog — ported from ERP common/
│       │   └── data/             # ResponsiveDataGrid (DataGrid ≥md / CardList <md)
│       └── features/
│           ├── auth/             # Login, Verify2fa, Setup2fa, ForgotPassword, ResetPassword, AcceptInvite
│           ├── dashboard/        # cards + MUI X Charts + recent activity
│           ├── users/            # Tenants list/detail (ERP companies), filters, bulk, CSV
│           ├── plans/            # Plan CRUD per product + feature matrix + plan users
│           ├── subscriptions/    # list + change-plan/extend/cancel/reactivate
│           ├── payments/         # manual entry, refund, invoice view
│           ├── products/         # registry, masked API key, rotate, health, sync
│           ├── adminTeam/        # invite, roles, login history, 2FA status, reset-2FA
│           ├── announcements/    # announcements + message templates
│           ├── settings/         # company/tax info, require-2FA toggle, security (self 2FA)
│           └── audit/            # Audit Log viewer + filters/export
└── backend/
    ├── manage.py  requirements.txt  build.sh  .env.example
    ├── config/
    │   ├── settings/{base,dev,prod}.py   # port ERP split; prod adds spectacular/cookie JWT
    │   ├── urls.py  wsgi.py
    └── apps/
        ├── core/                 # TimestampedModel, StandardPagination, health/ping views,
        │                         #   exceptions, lockout/throttle helpers (port)
        ├── accounts/             # AdminUser, AdminInvitation, BackupCode, LoginAttempt,
        │                         #   seed_admin command, auth+2FA services, permissions
        ├── products/             # Product registry + adapters/{base,erp}.py + sync service
        ├── plans/                # Plan + PlanFeature (per-product mirror)
        ├── subscriptions/        # Subscription mirror (per product+tenant)
        ├── payments/             # Payment ledger (Admin-owned) + invoice number seq
        ├── audit/                # immutable AuditLog + log_action() helper
        └── notifications/        # Announcement, MessageTemplate, PlatformSetting (singleton)
```

Backend deps added vs ERP (only these): `drf-spectacular`, `pyotp`,
`qrcode[pil]`, `cryptography` (Fernet for TOTP secrets + product API keys),
`requests` (adapter HTTP). No Celery/Redis — `sync_products`,
`expire_invitations`, `purge_old_login_attempts` are management commands run
by Render Cron Jobs.

---

## 4. Data models (Admin Neon DB `webryxon_admin`)

All models: `TimestampedModel` (`created_at/updated_at`), DRF serializers
whitelist fields, no raw secrets in any API response.

### accounts
| Model | Key fields |
|---|---|
| `AdminUser` (custom user, `USERNAME_FIELD=email`) | `email` unique (normalized), `full_name`, `phone`, `role` ∈ `super_admin\|admin\|support`, `is_active`; 2FA: `totp_secret_enc` (Fernet, nullable), `totp_enabled`, `totp_confirmed_at`; lockout: `failed_login_count`, `locked_until`; `last_login_at/ip`, `password_changed_at`, `display_preferences` JSON (port ERP) |
| `AdminInvitation` | `email`, `role`, `invited_by` FK, `token_hash` unique (SHA-256 of raw token; raw only in email), `status` pending/accepted/expired/cancelled, `expires_at` (default 48h, port ERP `INVITE_EXPIRY_HOURS`), `accepted_at/by` |
| `BackupCode` | `user` FK, `code_hash` (hashed), `used_at` nullable (single-use), created via `make_password` |
| `LoginAttempt` | `email`, `user` FK null, `ip`, `user_agent`, `success`, `reason` (`bad_password\|locked\|no_2fa\|bad_2fa\|disabled\|ok`), created — powers lockout + Admin-Team login history |

### products
| Model | Key fields |
|---|---|
| `Product` | `name`, `slug` unique, `description`, `status` active/inactive/maintenance, `adapter_key` (`erp` …), `base_url` (e.g. `https://<erp-api>/api/platform/v1`), `api_key_enc` (Fernet; API returns masked `••••last4` only), `feature_flags` JSON, `health_status` unknown/healthy/unhealthy, `last_health_check_at`, `last_synced_at`, `sort_order` |

### plans (mirror of ERP `Plan`/`PlanFeature`, scoped by product)
| Model | Key fields |
|---|---|
| `Plan` | `product` FK, `code`, unique(`product`,`code`), `name`, `tagline/description`, `monthly_price`/`yearly_price` Decimal null (ERP default), `currency` default INR, `default_billing_cycle`, `trial_days` (7), `limits` JSON `{max_users,max_products,…}` (port), `highlights` JSON, `is_active`, `sort_order`, `external_id` (ERP plan id if present) |
| `PlanFeature` | `plan` FK, `feature_key`, unique(`plan`,`feature_key`), `is_enabled`, `category`, `display_label`, `value_label`, `tooltip`, `sort_order` — identical shape to ERP |

> Phase note: ERP plan definitions are code-seeded (`ensure_default_plans()`).
> v1 Plan CRUD edits the Admin mirror (prices/limits/features used for MRR
> and reporting); pushing plan-definition changes back into ERP needs an ERP
> platform endpoint (Phase 1b, Q2). Subscription *assignment* changes already
> write through to ERP today.

### subscriptions / tenants (mirrors)
| Model | Key fields |
|---|---|
| `Tenant` ("Users" module rows in v1) | `product` FK, `external_id` (ERP Business id; CharField for future products), unique(`product`,`external_id`), `name`, `owner_name/email/phone` snapshots, `industry_*`, `is_onboarded`, `is_active`, `usage_summary` JSON (ERP `get_usage_counts`), `raw` JSON snapshot, `source_updated_at` |
| `Subscription` | `product` FK, `tenant` OneToOne, `plan` FK null (unresolved ERP plan code kept in `raw`), `status` ∈ trial/active/trial_expired/expired/cancelled/suspended (ERP `suspended` retained; `expired/cancelled` are Admin-side terminal states), `trial_start/end`, `plan_start`, `renewal_date` (current period end), `cancelled_at`, `notes`, `raw` JSON |
| `UserAccess` (Phase 1b) | `product`, `tenant`, `external_user_id`, `email`, `role_in_product`, `status` — added when ERP exposes per-user listing; v1 tenant owner fields cover the Users list |

### payments (Admin-owned — ERP has no payment ledger)
| Model | Key fields |
|---|---|
| `Payment` | `product` FK, `subscription` FK null, `tenant` FK null, `amount` Decimal, `currency`, `status` pending/completed/failed/refunded/partially_refunded, `method` cash/bank_transfer/upi/card/other/manual, `paid_at`, `reference`, `invoice_number` (generated `INV-YYYY-####`), `notes`, `recorded_by` FK AdminUser, `refunded_at/amount/reason`, `metadata` JSON |

MRR definition (fixed now to avoid rework): sum over `status=active`
subscriptions of the plan's monthly-equivalent price
(`monthly_price`, else `yearly_price/12`, else 0). Revenue = completed
payments in period. The two are reported separately on the Dashboard.

### audit / notifications
| Model | Key fields |
|---|---|
| `AuditLog` (immutable — `save`/`delete` raise, port ERP) | `actor` FK null (system), `actor_email`, `actor_role`, `action` (e.g. `auth.login`, `auth.login_failed`, `2fa.enabled`, `2fa.reset`, `tenant.suspend`, `plan.update`, `payment.refund`, `product.api_key.rotate`, `admin.invite`), `target_type`, `target_id`, `product` FK null, `ip_address`, `user_agent`, `before`/`after` JSON (secrets stripped), indexes on (`action,-created_at`), (`target_type,target_id`) |
| `Announcement` | `title`, `body`, `product` FK null (= all), `audience` all/`role:*`, `is_published`, `published_at`, `expires_at`, `created_by` |
| `MessageTemplate` | `key` (invite, password_reset, …), `channel` email/sms, `subject`, `body`, `product` FK null, `is_active` |
| `PlatformSetting` (singleton) | company name/support contacts, tax label/number/rate, currency, `require_2fa` bool (default false → enable after enrollment), `invite_expiry_hours`, `session_idle_minutes` |

### Roles
| Role | Read | Mutate business data | Invite admins / assign roles | Reset another admin's 2FA | Product API keys | Settings (`require_2fa`) | Audit log |
|---|---|---|---|---|---|---|---|
| `super_admin` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (+export) |
| `admin` | ✓ | ✓ | ✗ | ✗ | ✗ (read masked) | ✗ | ✓ |
| `support` | ✓ | ✗ (403 on any non-GET) | ✗ | ✗ | ✗ | ✗ | ✗ |

Enforced in DRF permission classes (`IsSuperAdmin`, `IsAdminOrAbove`,
`SupportReadOnly` — `apps/accounts/permissions.py`) **and** mirrored in
frontend `RoleGuard`/nav `roles[]`. Support CSV export of tenants is allowed
(it is a read); audit-log export is super-admin only.

---

## 5. API design

Base: `/api/v1/` (ERP convention). Envelope: `StandardPagination`
(`{count,next,previous,results}`, `page_size` default 25 / max 200),
`django-filter` + search + ordering on every list, errors as `{detail}` or
field errors, throttles per scope (`login`, `invite_create`, … ported).
Every list accepts `?product=<slug>`; omitted = all products.
OpenAPI: drf-spectacular at `GET /api/schema/`, Swagger UI `GET /api/docs/`
(JWT security scheme). Health (public, port ERP): `GET /api/health/`,
`GET /api/ping/`.

### 5.1 Auth (no registration endpoint exists — invites only)
| Method & path | Auth | Behaviour |
|---|---|---|
| `POST auth/login/` `{email,password}` | public, throttled | Lockout check (5 fails → 15 min, env-tunable) → password check → audit `auth.login_failed` on failure. Success w/o 2FA obligation → tokens. If `totp_enabled`, or `require_2fa` and not enrolled → **no tokens**, returns `{requires_2fa\|requires_setup:true, pre_auth_token}` (5-min signed JWT, custom claim) |
| `POST auth/login/verify-2fa/` `{pre_auth_token, code\|backup_code}` | pre-auth token only | `pyotp` verify (±1 window) or consume a `BackupCode`; audit outcome; returns tokens |
| `POST auth/2fa/setup/` | pre-auth **or** full token (enrollment) | Returns `{otpauth_uri, qr_png_base64, secret_once}` (backend `qrcode[pil]`; secret shown once over HTTPS) |
| `POST auth/2fa/confirm/` `{code}` | same | Enables TOTP, stores Fernet-encrypted secret, returns 8 backup codes **once** (shown once, hashed at rest) |
| `POST auth/2fa/disable/` `{password, code}` | full | Self-service disable; audited |
| `POST auth/2fa/backup-codes/regenerate/` | full | Invalidates old codes, returns new set once; audited |
| `POST auth/refresh/` | refresh **cookie** | Rotates refresh (blacklist old, port ERP SimpleJWT config: access 30m, refresh 14d), returns new access |
| `POST auth/logout/` | full | Blacklists refresh cookie; audited |
| `GET/PATCH auth/me/` | full | Profile + `display_preferences` (port ERP `MeView`) |
| `POST auth/password/change/` | full | Current + new; validators: min 12 chars, similarity/common/numeric (stricter than ERP's 6) |
| `POST auth/password/forgot/` | public, throttled | Always generic 200; emails reset link if account exists (port ERP pattern) |
| `POST auth/password/reset/` `{uid,token,new_password}` | public | Django `PasswordResetTokenGenerator` (port ERP) |
| `GET auth/invite/verify/?token=` · `POST auth/invite/accept/` `{token,full_name,password}` | public | One-time set-password from `AdminInvitation` (expiry checked, status → accepted) |

Seeded first admin: `manage.py seed_admin` (custom command; reads
`SEED_ADMIN_EMAIL/PASSWORD/FULL_NAME` from env, idempotent — refuses to
overwrite an existing account, forces password change/2FA setup on first
login if configured). Run once after first deploy (§8).

### 5.2 Resource endpoints (viewsets)
| Endpoint | Roles (write) | Notes |
|---|---|---|
| `GET/POST/PATCH/DELETE products/` | super | `api_key` write-only + masked read; actions: `POST {id}/health-check/`, `POST {id}/sync/` (mirror refresh), `POST {id}/rotate-api-key/` (super, audited) |
| `GET/POST/PATCH/DELETE plans/` · `GET plans/{id}/tenants/` | admin+ | Filter `product,status`; per-product CRUD (mirror; see §4 note) |
| `GET tenants/` · `GET tenants/{id}/` | support read | Panel "Users": search/filter (`product,status,plan,industry,onboarded,date`), sort, server pagination. Detail aggregates: subscription, usage, payments, plan history (from AuditLog), login history of owner if available |
| `POST tenants/{id}/suspend\|reactivate\|change-plan\|extend-trial\|set-renewal/` | admin+ | Write-through ERP adapter → re-sync mirror row → audit before/after |
| `POST tenants/bulk/` `{ids,action,...}` | admin+ | Same actions in bulk; per-item result list |
| `GET tenants/export.csv` | support+ | Streaming CSV from mirror (filters honoured) |
| `GET/POST subscriptions/` + same lifecycle actions as tenants | admin+ | Status filter trial/active/expired/cancelled/suspended; "expiring soon" = `renewal_date`/`trial_end` within 14d |
| `CRUD payments/` · `POST payments/{id}/refund/` · `GET payments/{id}/invoice/` | admin+ | Manual entry, refund marking; invoice = JSON for printable view in v1 (PDF via reportlab port = Phase 2) |
| `CRUD admin-team/` (AdminUser) · `POST admin-team/invite/` · `POST {id}/deactivate\|reactivate\|resend-invite/` · `POST {id}/reset-2fa/` · `GET {id}/login-history/` · `GET {id}/2fa-status/` | super (list: super+admin) | Role change guarded (cannot demote/deactivate the last `super_admin`) |
| `CRUD announcements/` · `CRUD templates/` | admin+ |  |
| `GET/PATCH settings/` (PlatformSetting) | super (PATCH) | Incl. `require_2fa` toggle |
| `GET audit-logs/` (read-only) · `GET audit-logs/export.csv` | super+admin (export: super) | Filters actor/action/product/target/date |
| `GET dashboard/stats/?product=&period=7d\|30d` | all roles | Cards (total/active tenants, signups today/7d/30d, active subs, MRR, revenue, expiring ≤14d), series `{signups[], revenue[]}`, `plan_distribution[]`, `recent_activity[]` (AuditLog) — computed from mirrors+payments, no live ERP call |

### 5.3 ERP adapter contract (existing endpoints, wrapped 1:1)
`products/adapters/erp.py::ERPAdapter` (timeout 30s, 60s on cold-start retry
mirroring ERP frontend behaviour; upstream failure → `502 {detail}` +
`StaleRefreshNotice` UX from mirror):

```
GET  accounts/?q=&status=&plan=        → sync Tenants+Subscriptions (+embedded Plans)
GET  accounts/<id>/                    → get_tenant / refresh one mirror row
POST accounts/<id>/change-plan/        {plan_code,status,plan_start,renewal_date,notes}
POST accounts/<id>/extend-trial/       {days | trial_end}
POST accounts/<id>/set-renewal/        {renewal_date}
POST accounts/<id>/suspend|reactivate/ change-industry/   plan-requests list/mark-handled
GET  <erp-root>/health/                → Product.health_status/last_health_check_at
```
Header: `X-Platform-Api-Key: <Product.api_key>` (decrypted server-side only).
`sync_products` command upserts `Plan/PlanFeature` (from embedded serializer
rows), `Tenant`, `Subscription` per product and stamps `last_synced_at`.

**Phase 1b ERP extensions (separate ERP-repo change, needed for full spec):**
`POST /api/platform/v1/accounts/` (create tenant+owner), per-user list/edit,
`POST …/users/<id>/reset-password/`, plan-definition write-back, pagination
on `accounts/`. Panel stubs these adapter methods behind the same protocol
so the UI lights up without panel rewrites when they land.

---

## 6. Security design (summary)
- Passwords: Django PBKDF2 default hasher, strong validators (min 12).
- JWT: access 30m (memory only in SPA), refresh 14d **HttpOnly Secure cookie**
  (`SameSite=Lax` — API on a subdomain of the same registrable domain;
  rotation + blacklist ported from ERP). Idle session timeout in SPA
  (default 30 min, warn 2 min before logout). CSRF: cookie refresh uses a
  custom header requirement + `CSRF_TRUSTED_ORIGINS` (JWT bearer API is
  otherwise CSRF-exempt by design).
- 2FA: TOTP (`pyotp`), secrets Fernet-encrypted at rest, backup codes hashed
  + single-use, `require_2fa` org-wide toggle (enrollment-forced login path),
  super-admin reset endpoint (audited, forces re-enrollment).
- Lockout/rate-limit: per-account counter + `locked_until` (5 fails/15 min),
  DRF throttles on login/invite/reset scopes, all failures to `LoginAttempt`
  + `AuditLog` (who/what/when/IP/UA/before-after, IP from `X-Forwarded-For`
  first hop as in ERP platform audit).
- Headers/transport: prod settings ported from ERP (HSTS, SSL redirect,
  secure cookies), strict CORS origins = admin domain only, secrets only via
  env (`TOKEN_ENCRYPTION_KEY`, `DJANGO_SECRET_KEY`, per-product keys
  encrypted in DB), no public signup route, invite tokens hashed at rest.

Deviation flagged: ERP stores tokens in localStorage; Admin uses HttpOnly
refresh cookie per "secure cookies" requirement (decision Q3).

---

## 7. Frontend design (reuse map)
- **Shell:** port `AppShell/DesktopSidebar/BottomNav/MoreDrawer` → TS.
  Desktop: sticky AppBar + collapsible permanent Drawer; mobile: sticky
  AppBar (hamburger → temporary Drawer) + BottomNav (Dashboard, Users,
  Plans, Payments, More). TopBar adds `ProductSwitcher` (All Products /
  ERP / future, persisted, drives `?product=`), theme menu (light/dark/
  system), avatar menu (Profile, Security→2FA, Logout).
- **Nav:** `config/navigation.ts` ported — each item `{key,label,path,icon:
  MUI Outlined, roles[], mobilePrimary}`; `RoleGuard` hides/restricts routes
  (`/admin-team`, `/settings`, product keys = super only).
- **Lists:** new `ResponsiveDataGrid` = MUI X `DataGrid` (server-side
  pagination/sorting, checkbox bulk selection) at `≥md`, ERP-style mobile
  cards below — same query state drives both. Skeletons via ported
  `StateViews.LoadingView`, empty/error/stale views ported.
- **Dashboard:** stat `Card`s + MUI X Charts (`LineChart` signups/revenue,
  `PieChart` plan distribution) + recent-activity list from AuditLog.
- **Forms/dialogs:** ported `ResponsiveDialog`, generalised `ConfirmDialog`
  (from ERP `ConfirmDeleteDialog`), `FormDialog` shells; validated MUI
  `TextField`s (no extra form lib — matches ERP). Snackbar toasts via ported
  `NotificationStack`/`uiSlice`.
- **State:** Redux Toolkit slices per feature (port `authSlice/uiSlice`
  patterns). No react-query in v1 (ERP parity).
- **Theme:** ported `createAppTheme` factory (`#1F665A`/`#3FA493`) to TS;
  density compact default, ≥44px touch targets `<600px` (already in ERP theme).

Routes: public `/login`, `/login/verify-2fa`, `/login/setup-2fa`,
`/forgot-password`, `/reset-password/:uid/:token`, `/accept-invite/:token`;
protected `/dashboard`, `/users`, `/users/:id`, `/plans`, `/subscriptions`,
`/payments`, `/payments/:id/invoice`, `/products`, `/admin-team`,
`/announcements`, `/settings`, `/audit-log`.

---

## 8. Hosting: Render + Neon (mirrors ERP `render.yaml` patterns)
- **Neon:** separate database `webryxon_admin` (own project or same project,
  separate DB). Use the **pooled** (`-pooler`) connection string for Render,
  direct string for local migrations; `?sslmode=require`, `CONN_MAX_AGE=60`.
- **Render blueprint (`render.yaml` in this repo):**
  1. `webryxon-admin-api` — Python 3.11.9 web service, `rootDir: backend`,
     `buildCommand: ./build.sh` (pip install → collectstatic → migrate),
     `startCommand: gunicorn config.wsgi:application --bind 0.0.0.0:$PORT
     --workers 2 --timeout 120`, health check `/api/health/`.
  2. `webryxon-admin-web` — static site, `rootDir: frontend`,
     `npm ci && npm run build`, publish `dist`, rewrite `/* → /index.html`.
  3. `webryxon-admin-cron` — Cron Job: `sync_products` daily (+
     `expire_invitations` hourly). No Celery/Redis.
- **Custom domains:** `admin.<domain>` → static site; `api.<domain>` (or
  `admin-api.<domain>`) → backend. Same registrable domain keeps the refresh
  cookie `SameSite=Lax`-compatible. CORS/CSRF origins = exactly
  `https://admin.<domain>`.
- **Backend env vars** (`sync: false` unless generateValue):
  `DJANGO_SECRET_KEY` (generate), `TOKEN_ENCRYPTION_KEY` (Fernet — generate
  once, **backing it up is mandatory**: losing it locks out all TOTP secrets
  and product keys), `DJANGO_DEBUG=False`, `APP_ENV=production`,
  `DJANGO_SETTINGS_MODULE=config.settings.prod`, `DATABASE_URL`,
  `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`,
  `FRONTEND_URL`, `EMAIL_HOST/PORT/USE_TLS/USER/PASSWORD`,
  `DEFAULT_FROM_EMAIL`, `SEED_ADMIN_EMAIL/PASSWORD/FULL_NAME` (one-time),
  `ERP_BASE_URL`, `ERP_PLATFORM_API_KEY` (copied from ERP's
  `PLATFORM_ADMIN_API_KEY`; stored encrypted on the Product row at seed).
  Frontend env (build-time): `VITE_API_BASE_URL=https://api.<domain>/api/v1`.
- **First-time setup (runbook in README):**
  1. Create Neon DB → set `DATABASE_URL` (pooled, sslmode) on Render.
  2. Apply blueprint; set all `sync:false` vars (incl. `SEED_ADMIN_*`,
     `ERP_*` copied from the ERP service env).
  3. Deploy (build migrates automatically).
  4. Render Shell: `python manage.py seed_admin` → `python manage.py
     seed_erp_product` (creates Product from env) → `python manage.py
     sync_products` (first mirror pull).
  5. Log in at `admin.<domain>`, complete 2FA enrollment (QR + backup codes).
  6. Invite other admins (Admin Team) — they enroll 2FA on first login.
  7. Settings → enable **Require 2FA** once all admins enrolled.
  8. Remove `SEED_ADMIN_PASSWORD` from Render env; point UptimeRobot at
     `/api/ping/` every 5 min if on free tier (ERP keep-alive pattern).
  9. Verify ERP side: ERP service must have `PLATFORM_ADMIN_API_KEY` set
     (already supported by `views_platform.py`); share the same value.

---

## 9. Build order (module by module, after confirmation)

| Step | Scope | Tests gate |
|---|---|---|
| **0 Skeleton** | Monorepo, settings split, health/ping, theme + AppShell/BottomNav/ProductSwitcher shell, `render.yaml`, CI-less local run | `manage.py check`, frontend build, `/api/health/` 200 |
| **1 Auth** | `AdminUser`, `seed_admin`, login+lockout+throttle, cookie JWT refresh/logout, invite accept, password change/reset/forgot, audit login events; frontend login pages + guards | API tests: login, lockout, refresh rotation/blacklist, invite expiry/single-use, reset flow, no register route |
| **2 2FA** | pyotp setup/confirm/disable, backup codes, `require_2fa` forced-enrollment path, super-admin reset; frontend QR setup + verify screens | Tests: TOTP accept/reject/window, backup single-use, require-2FA blocks data access, reset endpoint RBAC |
| **3 Products + Users** | `Product` registry, `ERPAdapter`, `sync_products` + cron, mirror `Tenant/Subscription`; Users list/detail/bulk/CSV + lifecycle actions; ProductSwitcher wiring | Tests: adapter mapping (mock HTTP), sync idempotency, suspend/change-plan write-through + audit before/after, permission matrix (support read-only) |
| **4 Plans + Subscriptions** | Plan/PlanFeature CRUD per product, plan-tenants view; Subscription list/actions, expiring-soon | Tests: plan CRUD RBAC, unique(product,code), subscription lifecycle actions |
| **5 Payments + Dashboard** | Manual payment CRUD, refund, invoice view; dashboard stats/charts/recent activity (product filter) | Tests: MRR/revenue math, refund state rules, dashboard aggregation with fixtures |
| **6 Admin Team + misc** | Admin-Team UI (invite/roles/login history/2FA status), Announcements, Settings, Audit viewer + export | Tests: last-super-admin guard, audit immutability/filters |
| **7 Harden + deploy** | OpenAPI `docs/`, README runbook, Render deploy + Neon verification, smoke test (login→2FA→sync→suspend) | Full test suite green; live health/dashboard check |

Each step: migrations → serializers/viewsets/filters → permissions → tests →
frontend route/nav/RoleGuard → audit events. No step starts before the
previous step's tests pass.

---

## 10. Open decisions (asked alongside this proposal)

- **Q1 Sync strategy** — hybrid mirror + write-through (proposed) vs live
  proxy only vs Admin DB authoritative.
- **Q2 ERP scope** — ship v1 on existing ERP platform endpoints (no ERP-user
  create/reset-password, no plan-definition write-back), extending ERP in a
  follow-up; or extend the ERP platform API first and delay the panel.
- **Q3 Refresh token storage** — HttpOnly Secure cookie (proposed, deviates
  from ERP localStorage) vs ERP-style localStorage tokens.
- **Q4 Payments** — manual ledger only in v1 (proposed; matches ERP's
  no-gateway reality) vs integrating a payment gateway now.
- **Q5 Approval** — approve this structure/models/API and build Step 1 (Auth)
  next, or request changes first.
