"""Seed/update BOTH Webryxon ERP server entries (Production + Test).

    python manage.py seed_erp_product            # create/update registry rows
    python manage.py seed_erp_product --sync     # ... then mirror-sync both
    python manage.py seed_erp_product --sync --slug erp-test

Production row (slug `erp`, environment=production):
    ERP_BASE_URL (default: production Render URL) + ERP_PLATFORM_API_KEY

Test row (slug `erp-test`, environment=test):
    ERP_TEST_BASE_URL (default: local ERP dev server
    http://127.0.0.1:8002/api/platform/v1) + ERP_TEST_PLATFORM_API_KEY
    (falls back to ERP_PLATFORM_API_KEY — the local test ERP shares the key).

Each row is a separate server: own base URL, own encrypted API key, own
mirrored tenants/plans. Switch between them in the top-bar product switcher.
API keys are stored Fernet-encrypted; only masked forms are printed.
Idempotent: re-running updates base URL/key/name on the existing rows.
"""
import os

from django.core.management.base import BaseCommand

from apps.products.models import Product
from apps.products.services import sync_product
from apps.products.adapters.base import ProductUpstreamError

# Verified live 2026-12-11: ERP production host is webryxon-erp.onrender.com
# (ERP frontend .env.production); webryxon-erp-api.onrender.com 404s.
DEFAULT_ERP_BASE_URL = "https://webryxon-erp.onrender.com/api/platform/v1"
# Local ERP dev server pointed at the separate test database
# (ERP backend/.env.local DATABASE_URL, e.g. Neon `webryxon-erp-local`).
DEFAULT_ERP_TEST_BASE_URL = "http://127.0.0.1:8002/api/platform/v1"

ERP_DESCRIPTION = (
    "Webryxon ERP — mobile-first billing, stock, purchases, customers, "
    "invoicing and reports for small shops and service businesses. "
    "Integrated via the ERP platform API (/api/platform/v1/)."
)
ERP_TEST_DESCRIPTION = (
    "Webryxon ERP TEST server — development/test companies only. Synced from "
    "the test ERP instance (local dev server by default); never mixes with "
    "production customers. Integrated via the ERP platform API (/api/platform/v1/)."
)

FEATURE_FLAGS = {
    "platform_api": True,
    "manual_plan_requests": True,
    "sync_enabled": True,
}


def _seed_server(slug, name, description, environment, base_url, api_key, sort_order):
    """Create/update one server row. Returns (product, changed_fields)."""
    base_url = (base_url or "").strip().rstrip("/")
    api_key = (api_key or "").strip()
    product, created = Product.objects.get_or_create(
        slug=slug,
        defaults={
            "name": name,
            "description": description,
            "environment": environment,
            "adapter_key": "erp",
            "base_url": base_url,
            "feature_flags": dict(FEATURE_FLAGS),
            "sort_order": sort_order,
        },
    )
    changed = []
    if not created:
        updates = {}
        if base_url and product.base_url != base_url:
            updates["base_url"] = base_url
        if product.name != name:
            updates["name"] = name
        if product.environment != environment:
            updates["environment"] = environment
        if not product.description:
            updates["description"] = description
        for field, value in updates.items():
            setattr(product, field, value)
            changed.append(field)
    if api_key and product.get_api_key() != api_key:
        product.set_api_key(api_key)
        changed.append("api_key_enc")
    if changed:
        product.save(update_fields=changed + ["updated_at"])
    return product, created, changed


class Command(BaseCommand):
    help = "Create/update the Webryxon ERP Production + Test server entries from env vars."

    def add_arguments(self, parser):
        parser.add_argument("--base-url", default=os.environ.get("ERP_BASE_URL", "") or DEFAULT_ERP_BASE_URL)
        parser.add_argument("--api-key", default=os.environ.get("ERP_PLATFORM_API_KEY", ""))
        parser.add_argument(
            "--test-base-url",
            default=os.environ.get("ERP_TEST_BASE_URL", "") or DEFAULT_ERP_TEST_BASE_URL,
        )
        parser.add_argument(
            "--test-api-key",
            default=os.environ.get("ERP_TEST_PLATFORM_API_KEY", "") or os.environ.get("ERP_PLATFORM_API_KEY", ""),
        )
        parser.add_argument("--slug", default="", help="Only seed/sync this server slug (erp | erp-test).")
        parser.add_argument("--sync", action="store_true", help="Run a full mirror sync after seeding.")

    def handle(self, *args, **options):
        servers = [
            (
                "erp", "Webryxon ERP — Production", ERP_DESCRIPTION,
                Product.Environment.PRODUCTION,
                options["base_url"], options["api_key"], 1,
            ),
            (
                "erp-test", "Webryxon ERP — Test", ERP_TEST_DESCRIPTION,
                Product.Environment.TEST,
                options["test_base_url"], options["test_api_key"], 2,
            ),
        ]
        if options["slug"]:
            servers = [s for s in servers if s[0] == options["slug"]]
            if not servers:
                self.stdout.write(self.style.ERROR(f"Unknown slug: {options['slug']} (use erp or erp-test)"))
                return

        seeded = []
        for slug, name, description, environment, base_url, api_key, sort_order in servers:
            product, created, changed = _seed_server(
                slug, name, description, environment, base_url, api_key, sort_order
            )
            seeded.append(product)
            action = "Created" if created else "Updated" if changed else "Already up to date"
            self.stdout.write(
                self.style.SUCCESS(
                    f"{action}: {product.name} ({product.slug}, {product.environment}) "
                    f"base_url={product.base_url or '-'} api_key={product.api_key_masked or '(not set)'}"
                )
            )
            if not product.has_api_key:
                key_hint = (
                    "ERP_TEST_PLATFORM_API_KEY or ERP_PLATFORM_API_KEY"
                    if environment == Product.Environment.TEST
                    else "ERP_PLATFORM_API_KEY"
                )
                self.stdout.write(
                    self.style.WARNING(
                        f"No API key set for {product.slug}. Set {key_hint} in this service's env "
                        "(same value as PLATFORM_ADMIN_API_KEY on that ERP server), re-run "
                        f"seed_erp_product --slug {product.slug}, or paste it via Products → Edit."
                    )
                )

        if options["sync"]:
            for product in seeded:
                if product.status != Product.Status.ACTIVE:
                    self.stdout.write(self.style.WARNING(f"Skipping sync for inactive product {product.slug}"))
                    continue
                try:
                    counts = sync_product(product)
                    self.stdout.write(self.style.SUCCESS(f"Sync OK {product.slug}: {counts}"))
                except ProductUpstreamError as exc:
                    self.stdout.write(self.style.ERROR(f"Sync failed {product.slug}: {exc.detail}"))
