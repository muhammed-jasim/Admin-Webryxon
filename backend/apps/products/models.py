from django.db import models
from django.utils import timezone

from apps.accounts.crypto import decrypt_secret, encrypt_secret
from apps.core.models import TimestampedModel


class Product(TimestampedModel):
    """Product registry entry: one Webryxon product (ERP first, more later).

    The per-product API key is Fernet-encrypted at rest, write-only through
    the API, and only ever decrypted server-side when the adapter calls out.
    """

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        INACTIVE = "inactive", "Inactive"
        MAINTENANCE = "maintenance", "Maintenance"

    class HealthStatus(models.TextChoices):
        UNKNOWN = "unknown", "Unknown"
        HEALTHY = "healthy", "Healthy"
        UNHEALTHY = "unhealthy", "Unhealthy"

    class Environment(models.TextChoices):
        PRODUCTION = "production", "Production"
        TEST = "test", "Test"
        STAGING = "staging", "Staging"
        DEVELOPMENT = "development", "Development"

    name = models.CharField(max_length=120)
    slug = models.SlugField(max_length=50, unique=True)
    description = models.TextField(blank=True)
    environment = models.CharField(
        max_length=20, choices=Environment.choices, default=Environment.PRODUCTION, db_index=True
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)
    adapter_key = models.CharField(max_length=30, default="erp")
    base_url = models.URLField(max_length=500, blank=True)
    api_key_enc = models.TextField(blank=True, default="")
    feature_flags = models.JSONField(default=dict, blank=True)
    health_status = models.CharField(
        max_length=16, choices=HealthStatus.choices, default=HealthStatus.UNKNOWN
    )
    health_detail = models.TextField(blank=True)
    last_health_check_at = models.DateTimeField(null=True, blank=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)
    sort_order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "name"]

    def __str__(self):
        return f"{self.name} ({self.slug})"

    # -- API key handling -------------------------------------------------- #
    def get_api_key(self):
        if not self.api_key_enc:
            return ""
        try:
            return decrypt_secret(self.api_key_enc)
        except Exception:
            return ""

    def set_api_key(self, plain_key):
        plain_key = (plain_key or "").strip()
        self.api_key_enc = encrypt_secret(plain_key) if plain_key else ""

    @property
    def api_key_masked(self):
        key = self.get_api_key()
        if not key:
            return ""
        return "••••" + key[-4:] if len(key) > 4 else "••••"

    @property
    def has_api_key(self):
        return bool(self.api_key_enc)

    def mark_health(self, healthy, detail=""):
        self.health_status = self.HealthStatus.HEALTHY if healthy else self.HealthStatus.UNHEALTHY
        self.health_detail = (detail or "")[:1000]
        self.last_health_check_at = timezone.now()
        self.save(update_fields=["health_status", "health_detail", "last_health_check_at", "updated_at"])
