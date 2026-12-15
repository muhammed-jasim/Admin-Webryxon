"""Mirror-sync all active products (or one via --slug). Run daily via Render Cron."""
from django.core.management.base import BaseCommand, CommandError

from apps.products.adapters.base import ProductUpstreamError
from apps.products.models import Product
from apps.products.services import sync_product


class Command(BaseCommand):
    help = "Sync product mirrors (plans/tenants/subscriptions) from each product's API."

    def add_arguments(self, parser):
        parser.add_argument("--slug", default="", help="Only sync this product slug.")

    def handle(self, *args, **options):
        queryset = Product.objects.filter(status=Product.Status.ACTIVE).order_by("sort_order", "name")
        if options["slug"]:
            queryset = queryset.filter(slug=options["slug"])
        products = list(queryset)
        if not products:
            raise CommandError("No active products to sync.")
        failures = []
        for product in products:
            try:
                counts = sync_product(product)
                self.stdout.write(self.style.SUCCESS(f"{product.slug}: {counts}"))
            except ProductUpstreamError as exc:
                failures.append((product.slug, exc.detail))
                self.stdout.write(self.style.ERROR(f"{product.slug}: FAILED — {exc.detail}"))
        if failures:
            raise CommandError(f"{len(failures)} product(s) failed to sync: {failures}")
