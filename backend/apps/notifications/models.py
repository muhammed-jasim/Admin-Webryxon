from django.db import models

from apps.core.models import TimestampedModel


class PlatformSetting(TimestampedModel):
    """Singleton platform settings (company info, tax, auth policy).

    Non-secret values only — secrets live exclusively in env vars.
    Announcements and message templates land in this app in the
    Notifications/Settings step.
    """

    company_name = models.CharField(max_length=120, default="Webryxon")
    support_email = models.EmailField(blank=True)
    support_phone = models.CharField(max_length=30, blank=True)
    tax_label = models.CharField(max_length=40, default="GSTIN", blank=True)
    tax_number = models.CharField(max_length=60, blank=True)
    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    currency = models.CharField(max_length=10, default="INR")
    require_2fa = models.BooleanField(default=False)
    invite_expiry_hours = models.PositiveIntegerField(default=48)
    session_idle_minutes = models.PositiveIntegerField(default=30)

    class Meta:
        verbose_name = "Platform setting"
        verbose_name_plural = "Platform settings"

    def __str__(self):
        return f"Platform settings ({self.company_name})"

    @classmethod
    def get_solo(cls):
        obj, _created = cls.objects.get_or_create(pk=1)
        return obj


def get_platform_setting():
    return PlatformSetting.get_solo()
