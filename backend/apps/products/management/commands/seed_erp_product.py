"""Seed/update the Webryxon ERP product registry entry from env vars.

    python manage.py seed_erp_product
    python manage.py seed_erp_product --sync

Reads ERP_BASE_URL (default: production Render URL) and ERP_PLATFORM_API_KEY.
The API key is stored Fernet-encrypted; only its masked form is printed.
Idempotent: re-running updates base URL/key on the existing 'erp' product.
"""
import os

from django.core.management.base import BaseCommand

from apps.products.models import Product
from apps.products.services import sync_product
from apps.products.adapters.base import ProductUpstreamError

# Verified live 2026-12-11: ERP production host is webryxon-erp.onrender.com
# (ERP frontend .env.production); webryxon-erp-api.onrender.com 404s.
DEFAULT_ERP_BASE_URL = "https://webryxon-erp.onrender.com/api/platform/v1"

ERP_DESCRIPTION = (
    "Webryxon ERP — mobile-first billing, stock, purchases, customers, "
    "invoicing and reports for small shops and service businesses. "
    "Integrated via the ERP platform API (/api/platform/v1/)."
)


class Command(BaseCommand):
    help = "Create/update the Webryxon ERP product from ERP_BASE_URL / ERP_PLATFORM_API_KEY env vars."

    def add_arguments(self, parser):
        parser.add_argument("--base-url", default=os.environ.get("ERP_BASE_URL", "") or DEFAULT_ERP_BASE_URL)
        parser.add_argument("--api-key", default=os.environ.get("ERP_PLATFORM_API_KEY", ""))
        parser.add_argument("--sync", action="store_true", help="Run a full mirror sync after seeding.")

    def handle(self, *args, **options):
        base_url = (options["base_url"] or "").strip().rstrip("/")
        api_key = (options["api_key"] or "").strip()
        product, created = Product.objects.get_or_create(
            slug="erp",
            defaults={
                "name": "Webryxon ERP",
                "description": ERP_DESCRIPTION,
                "adapter_key": "erp",
                "base_url": base_url,
                "feature_flags": {
                    "platform_api": True,
                    "manual_plan_requests": True,
                    "sync_enabled": True,
                },
                "sort_order": 1,
            },
        )
        changed = []
        if not created:
            if base_url and product.base_url != base_url:
                product.base_url = base_url
                changed.append("base_url")
            if not product.description:
                product.description = ERP_DESCRIPTION
                changed.append("description")
        if api_key and product.get_api_key() != api_key:
            product.set_api_key(api_key)
            changed.append("api_key_enc")
        if changed:
            product.save(update_fields=changed + ["updated_at"])

        action = "Created" if created else "Updated" if changed else "Already up to date"
        self.stdout.write(
            self.style.SUCCESS(
                f"{action}: {product.name} ({product.slug}) base_url={product.base_url or '-'} "
                f"api_key={product.api_key_masked or '(not set)'}"
            )
        )
        if not product.has_api_key:
            self.stdout.write(
                self.style.WARNING(
                    "No API key set. Set ERP_PLATFORM_API_KEY in this service's env (same value as "
                    "PLATFORM_ADMIN_API_KEY on the ERP service), re-run seed_erp_product, or paste it "
                    "via Admin Panel → Products → Edit."
                )
            )
        if options["sync"]:
            try:
                counts = sync_product(product)
                self.stdout.write(self.style.SUCCESS(f"Sync OK: {counts}"))
            except ProductUpstreamError as exc:
                self.stdout.write(self.style.ERROR(f"Sync failed: {exc.detail}"))
