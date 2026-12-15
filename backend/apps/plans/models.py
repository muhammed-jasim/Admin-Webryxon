from django.db import models

from apps.core.models import TimestampedModel


class Plan(TimestampedModel):
    """Per-product subscription tier, mirrored from the product (ERP starter/business/pro).

    Sync merge rule: ERP is authoritative for code/name/limits/features; a
    price sent as null by ERP never overwrites a price set in Admin.
    """

    class BillingCycle(models.TextChoices):
        MONTHLY = "monthly", "Monthly"
        YEARLY = "yearly", "Yearly"

    product = models.ForeignKey("products.Product", on_delete=models.CASCADE, related_name="plans")
    external_id = models.CharField(max_length=64, blank=True, db_index=True)
    code = models.SlugField(max_length=40)
    name = models.CharField(max_length=80)
    description = models.TextField(blank=True)
    tagline = models.CharField(max_length=200, blank=True)
    monthly_price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    yearly_price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    currency = models.CharField(max_length=10, default="INR")
    default_billing_cycle = models.CharField(
        max_length=12, choices=BillingCycle.choices, default=BillingCycle.MONTHLY
    )
    trial_days = models.PositiveIntegerField(default=7)
    limits = models.JSONField(default=dict, blank=True)
    highlights = models.JSONField(default=list, blank=True)
    sort_order = models.PositiveSmallIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        unique_together = ("product", "code")
        ordering = ["product__sort_order", "sort_order", "name"]

    def __str__(self):
        return f"{self.product.slug}:{self.code}"

    @property
    def monthly_equivalent_price(self):
        if self.monthly_price is not None:
            return self.monthly_price
        if self.yearly_price is not None:
            return self.yearly_price / 12
        return None


class PlanFeature(TimestampedModel):
    """Feature-flag row per plan (mirrors ERP PlanFeature shape)."""

    plan = models.ForeignKey(Plan, on_delete=models.CASCADE, related_name="feature_rows")
    feature_key = models.SlugField(max_length=60)
    is_enabled = models.BooleanField(default=False)
    category = models.CharField(max_length=40, blank=True, default="Extras")
    display_label = models.CharField(max_length=120, blank=True)
    value_label = models.CharField(max_length=60, blank=True)
    tooltip = models.CharField(max_length=255, blank=True)
    sort_order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        unique_together = ("plan", "feature_key")
        ordering = ["plan__sort_order", "sort_order", "feature_key"]

    def __str__(self):
        return f"{self.plan.code}:{self.feature_key}={self.is_enabled}"
