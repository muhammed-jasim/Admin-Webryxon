from django.contrib import admin
from django.contrib.auth import get_user_model
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin

from .models import AdminInvitation, BackupCode, LoginAttempt

User = get_user_model()


@admin.register(User)
class AdminUserAdmin(DjangoUserAdmin):
    ordering = ["full_name", "email"]
    list_display = ["email", "full_name", "role", "is_active", "totp_enabled"]
    search_fields = ["email", "full_name"]
    readonly_fields = ["created_at", "updated_at", "last_login_at"]
    fieldsets = (
        (None, {"fields": ("email", "password")}),
        ("Profile", {"fields": ("full_name", "phone", "role", "display_preferences")}),
        ("Security", {"fields": ("totp_enabled", "totp_confirmed_at", "failed_login_count", "locked_until")}),
        ("Permissions", {"fields": ("is_active", "is_staff", "is_superuser", "groups", "user_permissions")}),
        ("Important dates", {"fields": ("last_login_at", "created_at", "updated_at")}),
    )
    add_fieldsets = (
        (None, {"classes": ("wide",), "fields": ("email", "full_name", "role", "password1", "password2")}),
    )


@admin.register(AdminInvitation)
class AdminInvitationAdmin(admin.ModelAdmin):
    list_display = ["email", "role", "status", "expires_at"]
    list_filter = ["status", "role"]


@admin.register(BackupCode)
class BackupCodeAdmin(admin.ModelAdmin):
    list_display = ["user", "used_at", "created_at"]


@admin.register(LoginAttempt)
class LoginAttemptAdmin(admin.ModelAdmin):
    list_display = ["email", "success", "reason", "ip_address", "created_at"]
    list_filter = ["success", "reason"]
