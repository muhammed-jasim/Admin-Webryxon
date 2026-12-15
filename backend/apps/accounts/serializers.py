from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils.encoding import force_str
from django.utils.http import urlsafe_base64_decode
from rest_framework import serializers

from .models import AdminInvitation, AdminUser

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    """Admin user shape returned by /auth/me and login. Never includes secrets."""

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "full_name",
            "phone",
            "role",
            "is_active",
            "totp_enabled",
            "last_login_at",
            "created_at",
        ]
        read_only_fields = fields


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, style={"input_type": "password"})


class Verify2faSerializer(serializers.Serializer):
    pre_auth_token = serializers.CharField(write_only=True)
    code = serializers.CharField(required=False, allow_blank=True, max_length=8)
    backup_code = serializers.CharField(required=False, allow_blank=True, max_length=32)

    def validate(self, attrs):
        code = (attrs.get("code") or "").strip()
        backup = (attrs.get("backup_code") or "").strip()
        if bool(code) == bool(backup):
            raise serializers.ValidationError("Provide either a 6-digit code or a backup code.")
        return attrs


class Confirm2faSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=8)


class Disable2faSerializer(serializers.Serializer):
    password = serializers.CharField(write_only=True, style={"input_type": "password"})
    code = serializers.CharField(required=False, allow_blank=True, max_length=8)
    backup_code = serializers.CharField(required=False, allow_blank=True, max_length=32)

    def validate(self, attrs):
        if not (attrs.get("code") or "").strip() and not (attrs.get("backup_code") or "").strip():
            raise serializers.ValidationError("Provide a 6-digit code or a backup code.")
        return attrs


class RegenerateBackupCodesSerializer(serializers.Serializer):
    password = serializers.CharField(write_only=True, style={"input_type": "password"})
    code = serializers.CharField(required=False, allow_blank=True, max_length=8)
    backup_code = serializers.CharField(required=False, allow_blank=True, max_length=32)

    def validate(self, attrs):
        if not (attrs.get("code") or "").strip() and not (attrs.get("backup_code") or "").strip():
            raise serializers.ValidationError("Provide a 6-digit code or a backup code.")
        return attrs


class MeSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=120, required=False)
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True)
    display_preferences = serializers.DictField(required=False)

    def validate_display_preferences(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError("display_preferences must be an object.")
        theme_mode = value.get("theme_mode")
        if theme_mode is not None and theme_mode not in ("light", "dark", "system"):
            raise serializers.ValidationError("theme_mode must be light, dark, or system.")
        return value


def validate_strong_password(password, user=None):
    try:
        validate_password(password, user=user)
    except DjangoValidationError as exc:
        raise serializers.ValidationError({"password": list(exc.messages)})


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True, style={"input_type": "password"})
    new_password = serializers.CharField(write_only=True, style={"input_type": "password"})

    def validate(self, attrs):
        user = self.context["request"].user
        if not user.check_password(attrs["current_password"]):
            raise serializers.ValidationError({"current_password": "Current password is incorrect."})
        validate_strong_password(attrs["new_password"], user=user)
        return attrs


class ForgotPasswordSerializer(serializers.Serializer):
    email = serializers.EmailField()


class ResetPasswordSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, style={"input_type": "password"})

    def validate(self, attrs):
        try:
            uid = force_str(urlsafe_base64_decode(attrs["uid"]))
            user = User.objects.get(pk=uid)
        except Exception:
            raise serializers.ValidationError({"uid": "Invalid reset link."})
        from django.contrib.auth.tokens import PasswordResetTokenGenerator

        if not PasswordResetTokenGenerator().check_token(user, attrs["token"]):
            raise serializers.ValidationError({"token": "This reset link is invalid or expired."})
        validate_strong_password(attrs["new_password"], user=user)
        attrs["user"] = user
        return attrs


class InviteCreateSerializer(serializers.Serializer):
    email = serializers.EmailField()
    role = serializers.ChoiceField(choices=AdminUser.Role.choices)

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("An admin with this email already exists.")
        return value


class EmptySerializer(serializers.Serializer):
    """No request body (setup/status-style actions)."""


class MessageSerializer(serializers.Serializer):
    detail = serializers.CharField()


class TokenResponseSerializer(serializers.Serializer):
    access = serializers.CharField()
    user = UserSerializer()


class LoginResponseSerializer(serializers.Serializer):
    access = serializers.CharField(required=False)
    user = UserSerializer(required=False)
    requires_2fa = serializers.BooleanField(required=False)
    requires_setup = serializers.BooleanField(required=False)
    pre_auth_token = serializers.CharField(required=False)


class MeResponseSerializer(serializers.Serializer):
    user = UserSerializer()


class Status2faResponseSerializer(serializers.Serializer):
    enabled = serializers.BooleanField()
    confirmed_at = serializers.DateTimeField(allow_null=True)
    backup_codes_remaining = serializers.IntegerField()
    required_by_policy = serializers.BooleanField()


class Setup2faResponseSerializer(serializers.Serializer):
    provisioning_uri = serializers.CharField()
    qr_png = serializers.CharField()
    secret_once = serializers.CharField()


class Confirm2faResponseSerializer(serializers.Serializer):
    backup_codes = serializers.ListField(child=serializers.CharField())
    access = serializers.CharField(required=False)
    user = UserSerializer(required=False)
    totp_enabled = serializers.BooleanField(required=False)


class InviteCreateResponseSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    email = serializers.EmailField()
    role = serializers.CharField()
    status = serializers.CharField()
    expires_at = serializers.DateTimeField()


class InviteVerifyResponseSerializer(serializers.Serializer):
    valid = serializers.BooleanField()
    email = serializers.EmailField(required=False)
    role = serializers.CharField(required=False)


class InviteAcceptSerializer(serializers.Serializer):
    token = serializers.CharField(write_only=True)
    full_name = serializers.CharField(max_length=120)
    password = serializers.CharField(write_only=True, style={"input_type": "password"})

    def validate_password(self, value):
        validate_strong_password(value)
        return value
