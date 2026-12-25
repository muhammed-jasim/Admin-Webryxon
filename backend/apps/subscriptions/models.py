from django.db import models

from apps.core.models import TimestampedModel


class Tenant(TimestampedModel):
    """Mirror of a product tenant/company (ERP Business + owner snapshot).

    "Users" in the panel lists Tenants; each tenant's individual product
    users are mirrored in TenantUser below (ERP platform users endpoint).
    """

    product = models.ForeignKey("products.Product", on_delete=models.CASCADE, related_name="tenants")
    external_id = models.CharField(max_length=64, db_index=True)
    name = models.CharField(max_length=150)
    owner_name = models.CharField(max_length=120, blank=True)
    owner_email = models.EmailField(blank=True, db_index=True)
    owner_phone = models.CharField(max_length=30, blank=True)
    phone = models.CharField(max_length=30, blank=True)
    address = models.TextField(blank=True)
    tax_number = models.CharField(max_length=60, blank=True)
    state = models.CharField(max_length=100, blank=True)
    country_code = models.CharField(max_length=16, blank=True)
    currency_code = models.CharField(max_length=10, blank=True, default="INR")
    industry_profile = models.CharField(max_length=100, blank=True)
    industry_profile_code = models.CharField(max_length=50, blank=True)
    industry_subtype = models.CharField(max_length=40, blank=True)
    is_onboarded = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    usage_summary = models.JSONField(default=dict, blank=True)
    external_created_at = models.DateTimeField(null=True, blank=True)
    raw = models.JSONField(default=dict, blank=True)

    class Meta:
        unique_together = ("product", "external_id")
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.name} ({self.product.slug}#{self.external_id})"


class Subscription(TimestampedModel):
    """Mirror of a tenant's subscription state in its product (ERP AccountSubscription)."""

    class Status(models.TextChoices):
        TRIAL = "trial", "Trial"
        ACTIVE = "active", "Active"
        TRIAL_EXPIRED = "trial_expired", "Trial Expired"
        EXPIRED = "expired", "Expired"
        CANCELLED = "cancelled", "Cancelled"
        SUSPENDED = "suspended", "Suspended"

    product = models.ForeignKey("products.Product", on_delete=models.CASCADE, related_name="subscriptions")
    tenant = models.OneToOneField(Tenant, on_delete=models.CASCADE, related_name="subscription")
    plan = models.ForeignKey(
        "plans.Plan", on_delete=models.SET_NULL, null=True, blank=True, related_name="subscriptions"
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.TRIAL, db_index=True)
    trial_start = models.DateTimeField(null=True, blank=True)
    trial_end = models.DateTimeField(null=True, blank=True)
    plan_start = models.DateTimeField(null=True, blank=True)
    renewal_date = models.DateField(null=True, blank=True)
    extra_users = models.PositiveIntegerField(default=0)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True)
    raw = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.tenant.name} — {self.plan.code if self.plan else 'no-plan'} ({self.status})"


def subscription_expiry(sub):
    """Return (expiry_status, days_to_expiry, expiry_date) for a Subscription.

    expiry_status is 'active' | 'expiring' (<= 7 days left) | 'expired',
    derived from the effective expiry date: `renewal_date` for paid plans,
    falling back to `trial_end` during trial. Terminal statuses
    (trial_expired/expired) always count as expired.
    """
    from django.utils import timezone

    if sub is None:
        return ("active", None, None)
    today = timezone.localdate()
    now = timezone.now()
    expiry_date = sub.renewal_date
    if expiry_date is None and sub.trial_end is not None:
        expiry_date = sub.trial_end.date()
    days = (expiry_date - today).days if expiry_date is not None else None
    expired = (
        sub.status in (Subscription.Status.TRIAL_EXPIRED, Subscription.Status.EXPIRED)
        or (sub.renewal_date is not None and sub.renewal_date < today)
        or (sub.status == Subscription.Status.TRIAL and sub.trial_end is not None and sub.trial_end < now)
    )
    if expired:
        return ("expired", days, expiry_date)
    if days is not None and 0 <= days <= 7:
        return ("expiring", days, expiry_date)
    return ("active", days, expiry_date)


class TenantUser(TimestampedModel):
    """Mirror of one product user inside a tenant (ERP User of a Business).

    Synced from the ERP platform users endpoint (account detail payloads and
    the per-account users list); write-through actions (activate/deactivate,
    password reset) go to ERP first, then this row is refreshed.
    """

    product = models.ForeignKey("products.Product", on_delete=models.CASCADE, related_name="tenant_users")
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="users")
    external_user_id = models.CharField(max_length=64, db_index=True)
    email = models.EmailField(db_index=True)
    full_name = models.CharField(max_length=120, blank=True)
    phone = models.CharField(max_length=30, blank=True)
    role = models.CharField(max_length=20, blank=True)
    is_account_owner = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    custom_role_name = models.CharField(max_length=80, blank=True)
    external_last_login_at = models.DateTimeField(null=True, blank=True)
    external_created_at = models.DateTimeField(null=True, blank=True)
    raw = models.JSONField(default=dict, blank=True)

    class Meta:
        unique_together = ("tenant", "external_user_id")
        ordering = ["-is_account_owner", "full_name", "email"]

    def __str__(self):
        return f"{self.full_name or self.email} ({self.tenant.name})"
