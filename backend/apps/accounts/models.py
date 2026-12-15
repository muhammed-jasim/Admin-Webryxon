from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.core.exceptions import PermissionDenied
from django.db import models
from django.utils import timezone

from apps.core.models import TimestampedModel


class AdminUserManager(BaseUserManager):
    """Manager using email as the unique login identifier (mirrors ERP UserManager)."""

    def create_user(self, email, password=None, **extra_fields):
        if not email:
            raise ValueError("Admin users must have an email address.")
        email = self.normalize_email(email)
        user = self.model(email=email, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("role", self.model.Role.SUPER_ADMIN)
        return self.create_user(email, password, **extra_fields)


class AdminUser(AbstractBaseUser, PermissionsMixin, TimestampedModel):
    """Webryxon Admin Panel operator. Accounts exist only via seed_admin or invitation."""

    class Role(models.TextChoices):
        SUPER_ADMIN = "super_admin", "Super Admin"
        ADMIN = "admin", "Admin"
        SUPPORT = "support", "Support (read-only)"

    email = models.EmailField(unique=True)
    full_name = models.CharField(max_length=120)
    phone = models.CharField(max_length=30, blank=True)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.ADMIN)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)

    # TOTP state. Secret is Fernet-encrypted at rest; never serialized.
    totp_secret_enc = models.TextField(blank=True, default="")
    totp_enabled = models.BooleanField(default=False)
    totp_confirmed_at = models.DateTimeField(null=True, blank=True)

    # Lockout state.
    failed_login_count = models.PositiveIntegerField(default=0)
    locked_until = models.DateTimeField(null=True, blank=True)

    last_login_at = models.DateTimeField(null=True, blank=True)
    last_login_ip = models.CharField(max_length=64, blank=True)
    password_changed_at = models.DateTimeField(null=True, blank=True)
    display_preferences = models.JSONField(default=dict, blank=True)

    objects = AdminUserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name"]

    class Meta:
        ordering = ["full_name", "email"]

    def __str__(self):
        return f"{self.full_name} ({self.email})"

    @property
    def is_super_admin_role(self):
        return self.role == self.Role.SUPER_ADMIN or self.is_superuser

    def is_locked(self):
        return bool(self.locked_until and timezone.now() < self.locked_until)


class BackupCode(TimestampedModel):
    """Single-use hashed TOTP recovery code."""

    user = models.ForeignKey(AdminUser, on_delete=models.CASCADE, related_name="backup_codes")
    code_hash = models.CharField(max_length=255)
    used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"BackupCode(user={self.user_id}, used={self.used_at is not None})"


class AdminInvitation(TimestampedModel):
    """One-time, expiring admin invite (raw token only ever leaves via email)."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        ACCEPTED = "accepted", "Accepted"
        EXPIRED = "expired", "Expired"
        CANCELLED = "cancelled", "Cancelled"

    email = models.EmailField(db_index=True)
    role = models.CharField(max_length=20, choices=AdminUser.Role.choices, default=AdminUser.Role.ADMIN)
    invited_by = models.ForeignKey(
        AdminUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sent_admin_invitations",
    )
    token_hash = models.CharField(max_length=64, unique=True, db_index=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    expires_at = models.DateTimeField()
    accepted_at = models.DateTimeField(null=True, blank=True)
    accepted_by = models.ForeignKey(
        AdminUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="accepted_admin_invitations",
    )

    class Meta:
        ordering = ["-created_at"]

    def sync_expiry(self):
        if self.status == self.Status.PENDING and timezone.now() >= self.expires_at:
            self.status = self.Status.EXPIRED
            self.save(update_fields=["status", "updated_at"])
        return self.status

    def __str__(self):
        return f"Invite<{self.email}:{self.role}> ({self.status})"


class LoginAttempt(TimestampedModel):
    """Every authentication attempt — powers lockout and Admin-Team login history."""

    email = models.EmailField(db_index=True)
    user = models.ForeignKey(
        AdminUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="login_attempts",
    )
    ip_address = models.CharField(max_length=64, blank=True, db_index=True)
    user_agent = models.CharField(max_length=255, blank=True)
    success = models.BooleanField(default=False)
    reason = models.CharField(max_length=40, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["email", "-created_at"]),
            models.Index(fields=["ip_address", "-created_at"]),
        ]

    def __str__(self):
        return f"{'OK' if self.success else 'FAIL'} {self.email} ({self.reason})"


# Re-exported guard used by audit tests pattern from ERP (kept for parity).
__all__ = ["AdminUser", "AdminInvitation", "BackupCode", "LoginAttempt", "PermissionDenied"]
