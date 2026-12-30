"""Seed/update Webryxon Speak server entries (Production + Test).

    python manage.py seed_speak_product            # create/update registry rows
    python manage.py seed_speak_product --sync     # ... then mirror-sync both
    python manage.py seed_speak_product --sync --slug speak-test

Production row (slug `speak`, environment=production):
    SPEAK_BASE_URL + SPEAK_PLATFORM_API_KEY

Test row (slug `speak-test`, environment=test):
    SPEAK_TEST_BASE_URL (default: http://127.0.0.1:8000/api/platform/v1)
    + SPEAK_TEST_PLATFORM_API_KEY (falls back to SPEAK_PLATFORM_API_KEY).
"""
import os

from django.core.management.base import BaseCommand

from apps.products.adapters.base import ProductUpstreamError
from apps.products.models import Product
from apps.products.services import sync_product

DEFAULT_SPEAK_BASE_URL = "https://webryxon-speak.onrender.com/api/platform/v1"
DEFAULT_SPEAK_TEST_BASE_URL = "http://127.0.0.1:8000/api/platform/v1"

SPEAK_DESCRIPTION = (
    "Webryxon Speak — AI voice coaching platform for English fluency. "
    "Lists learner accounts, subscriptions, usage metrics, and supports manual updates "
    "via the Speak platform API (/api/platform/v1/)."
)
SPEAK_TEST_DESCRIPTION = (
    "Webryxon Speak TEST server — development/test learner accounts only. "
    "Integrated via the Speak platform API (/api/platform/v1/)."
)

FEATURE_FLAGS = {
    "platform_api": True,
    "manual_plan_requests": False,
    "sync_enabled": True,
}


def _seed_server(slug, name, description, environment, base_url, api_key, sort_order):
    base_url = (base_url or "").strip().rstrip("/")
    api_key = (api_key or "").strip()
    product, created = Product.objects.get_or_create(
        slug=slug,
        defaults={
            "name": name,
            "description": description,
            "environment": environment,
            "adapter_key": "speak",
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
        if product.adapter_key != "speak":
            updates["adapter_key"] = "speak"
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
    help = "Create/update the Webryxon Speak Production + Test server entries from env vars."

    def add_arguments(self, parser):
        parser.add_argument("--base-url", default=os.environ.get("SPEAK_BASE_URL", "") or DEFAULT_SPEAK_BASE_URL)
        parser.add_argument("--api-key", default=os.environ.get("SPEAK_PLATFORM_API_KEY", ""))
        parser.add_argument(
            "--test-base-url",
            default=os.environ.get("SPEAK_TEST_BASE_URL", "") or DEFAULT_SPEAK_TEST_BASE_URL,
        )
        parser.add_argument(
            "--test-api-key",
            default=os.environ.get("SPEAK_TEST_PLATFORM_API_KEY", "") or os.environ.get("SPEAK_PLATFORM_API_KEY", ""),
        )
        parser.add_argument("--slug", default="", help="Only seed/sync this server slug (speak | speak-test).")
        parser.add_argument("--sync", action="store_true", help="Run a full mirror sync after seeding.")

    def handle(self, *args, **options):
        servers = [
            (
                "speak", "Webryxon Speak — Production", SPEAK_DESCRIPTION,
                Product.Environment.PRODUCTION,
                options["base_url"], options["api_key"], 3,
            ),
            (
                "speak-test", "Webryxon Speak — Test", SPEAK_TEST_DESCRIPTION,
                Product.Environment.TEST,
                options["test_base_url"], options["test_api_key"], 4,
            ),
        ]
        if options["slug"]:
            servers = [s for s in servers if s[0] == options["slug"]]
            if not servers:
                self.stdout.write(self.style.ERROR(f"Unknown slug: {options['slug']} (use speak or speak-test)"))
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
                    "SPEAK_TEST_PLATFORM_API_KEY or SPEAK_PLATFORM_API_KEY"
                    if environment == Product.Environment.TEST
                    else "SPEAK_PLATFORM_API_KEY"
                )
                self.stdout.write(
                    self.style.WARNING(
                        f"No API key set for {product.slug}. Set {key_hint} in this service's env "
                        "(same value as PLATFORM_ADMIN_API_KEY on that Speak server), re-run "
                        f"seed_speak_product --slug {product.slug}, or paste it via Products → Edit."
                    )
                )

        if options["sync"]:
            for product in seeded:
                if product.status != Product.Status.ACTIVE:
                    self.stdout.write(self.style.WARNING(f"Skipping sync for inactive product {product.slug}"))
                    continue
                if not product.base_url:
                    self.stdout.write(self.style.WARNING(f"Skipping sync for {product.slug} (base_url not set)"))
                    continue
                try:
                    counts = sync_product(product)
                    self.stdout.write(self.style.SUCCESS(f"Sync OK {product.slug}: {counts}"))
                except ProductUpstreamError as exc:
                    self.stdout.write(self.style.ERROR(f"Sync failed {product.slug}: {exc.detail}"))
