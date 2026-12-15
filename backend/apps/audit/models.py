from django.conf import settings
from django.core.exceptions import PermissionDenied
from django.db import models

from apps.core.models import TimestampedModel


class AuditLog(TimestampedModel):
    """Global immutable audit trail for every admin action (who/what/when/IP/before/after).

    Unlike the ERP's tenant-scoped log, this is global across products.
    `product_slug` is a denormalized snapshot (blank = platform-wide) so the
    log never depends on the products app's FK lifecycle.
    """

    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    actor_email = models.EmailField(blank=True)
    actor_role = models.CharField(max_length=20, blank=True)
    action = models.CharField(max_length=80, db_index=True)
    target_type = models.CharField(max_length=60)
    target_id = models.CharField(max_length=64, blank=True)
    product_slug = models.CharField(max_length=50, blank=True, db_index=True)
    ip_address = models.CharField(max_length=64, blank=True)
    user_agent = models.CharField(max_length=255, blank=True)
    before = models.JSONField(default=dict, blank=True)
    after = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["action", "-created_at"]),
            models.Index(fields=["target_type", "target_id", "-created_at"]),
            models.Index(fields=["actor", "-created_at"]),
        ]

    def save(self, *args, **kwargs):
        if self.pk is not None:
            raise PermissionDenied("Audit log entries are immutable and cannot be edited.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise PermissionDenied("Audit log entries are immutable and cannot be deleted.")

    def __str__(self):
        return f"{self.action} by {self.actor_email} ({self.created_at:%Y-%m-%d %H:%M})"
