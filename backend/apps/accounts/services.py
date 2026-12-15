"""Auth domain services: tokens, lockout, TOTP, backup codes, invitations."""
import base64
import hashlib
import io
import secrets
from datetime import timedelta

import pyotp
import qrcode
from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import check_password, make_password
from django.utils import timezone
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from apps.audit.services import client_ip, log_action
from apps.notifications.models import get_platform_setting

from .crypto import decrypt_secret, encrypt_secret
from .models import AdminInvitation, AdminUser, BackupCode, LoginAttempt

User = get_user_model()

BACKUP_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no ambiguous 0/O/1/I
AUTH_STEP_FULL = "full"
AUTH_STEP_PRE = "pre_auth"


# --------------------------------------------------------------------------- #
# Tokens & cookie
# --------------------------------------------------------------------------- #
def issue_token_pair(user):
    """Return (access_str, refresh_str) for a fully authenticated user."""
    refresh = RefreshToken.for_user(user)
    access = refresh.access_token
    access["auth_step"] = AUTH_STEP_FULL
    return str(access), str(refresh)


def make_pre_auth_token(user, reason):
    """Short-lived token usable only on verify/setup endpoints."""
    token = AccessToken.for_user(user)
    token["auth_step"] = AUTH_STEP_PRE
    token["pre_auth_reason"] = reason
    token.set_exp(lifetime=timedelta(minutes=settings.PRE_AUTH_TOKEN_MINUTES))
    return str(token)


def resolve_token_user(raw_token):
    """Validate a Bearer-style JWT string, return (user, claims) or raise TokenError."""
    token = AccessToken(raw_token)
    user_id = token.get(settings.SIMPLE_JWT.get("USER_ID_CLAIM", "user_id"))
    user = User.objects.filter(pk=user_id).first()
    if user is None or not user.is_active:
        raise TokenError("Invalid token user.")
    return user, token


def resolve_bearer(request):
    """Resolve (user, token) from the Authorization header. Returns (None, None) if absent."""
    header = (request.headers.get("Authorization") or "").strip()
    if not header.lower().startswith("bearer "):
        return None, None
    return resolve_token_user(header[7:].strip())


def refresh_cookie_kwargs():
    return {
        "key": settings.REFRESH_COOKIE_NAME,
        "httponly": True,
        "secure": not settings.DEBUG,
        "samesite": settings.REFRESH_COOKIE_SAMESITE,
        "path": settings.REFRESH_COOKIE_PATH,
        "max_age": int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()),
    }


def set_refresh_cookie(response, refresh_str):
    response.set_cookie(value=refresh_str, **refresh_cookie_kwargs())
    return response


def clear_refresh_cookie(response):
    kwargs = refresh_cookie_kwargs()
    kwargs["max_age"] = 0
    # delete_cookie() rejects httponly/samesite combos across versions; an
    # empty, immediately expiring cookie with identical attributes is equivalent.
    response.set_cookie(value="", **kwargs)
    return response


# --------------------------------------------------------------------------- #
# Login attempts / lockout
# --------------------------------------------------------------------------- #
def record_login_attempt(request, email, user=None, success=False, reason=""):
    return LoginAttempt.objects.create(
        email=(email or "")[:254],
        user=user if (user and getattr(user, "is_authenticated", False)) else None,
        ip_address=client_ip(request),
        user_agent=((request.META.get("HTTP_USER_AGENT", "") if request else "") or "")[:255],
        success=success,
        reason=(reason or "")[:40],
    )


def ip_failure_count(request, minutes=10):
    ip = client_ip(request)
    if not ip:
        return 0
    since = timezone.now() - timedelta(minutes=minutes)
    return LoginAttempt.objects.filter(ip_address=ip, success=False, created_at__gte=since).count()


def register_failed_login(request, email, user=None, reason="bad_password"):
    """Record a failed attempt, bump the account counter, lock at the threshold."""
    record_login_attempt(request, email, user=user, success=False, reason=reason)
    if user is not None:
        user.failed_login_count = (user.failed_login_count or 0) + 1
        fields = ["failed_login_count", "updated_at"]
        if user.failed_login_count >= settings.LOGIN_MAX_FAILURES and not user.is_locked():
            user.locked_until = timezone.now() + timedelta(minutes=settings.LOGIN_LOCKOUT_MINUTES)
            fields.append("locked_until")
        user.save(update_fields=fields)
    log_action(
        actor=user,
        action="auth.login_failed",
        target_type="admin_user",
        target_id=str(getattr(user, "pk", "") or ""),
        request=request,
        actor_email=email,
        after={"reason": reason, "locked": bool(user and user.is_locked())},
    )


def register_successful_login(request, user, via="password"):
    user.failed_login_count = 0
    user.locked_until = None
    user.last_login_at = timezone.now()
    user.last_login_ip = client_ip(request)
    user.save(update_fields=["failed_login_count", "locked_until", "last_login_at", "last_login_ip", "updated_at"])
    record_login_attempt(request, user.email, user=user, success=True, reason="ok")
    log_action(
        actor=user,
        action="auth.login",
        target_type="admin_user",
        target_id=str(user.pk),
        request=request,
        after={"via": via},
    )


# --------------------------------------------------------------------------- #
# TOTP
# --------------------------------------------------------------------------- #
def new_totp_secret():
    return pyotp.random_base32()


def provisioning_uri(user, secret):
    return pyotp.TOTP(secret).provisioning_uri(name=user.email, issuer_name="Webryxon Admin")


def qr_png_data_uri(uri):
    img = qrcode.make(uri)
    buffer = io.BytesIO()
    img.save(buffer, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode()


def verify_totp_code(secret_plain, code):
    cleaned = str(code or "").strip().replace(" ", "")
    if not cleaned.isdigit() or len(cleaned) != 6:
        return False
    return pyotp.TOTP(secret_plain).verify(cleaned, valid_window=1)


def user_totp_secret(user):
    if not user.totp_secret_enc:
        return ""
    try:
        return decrypt_secret(user.totp_secret_enc)
    except Exception:
        return ""


def verify_user_code(user, code):
    secret = user_totp_secret(user)
    return bool(secret and verify_totp_code(secret, code))


# --------------------------------------------------------------------------- #
# Backup codes
# --------------------------------------------------------------------------- #
def _format_backup_code(raw):
    raw = raw.upper()
    return "-".join(raw[i:i + 4] for i in range(0, len(raw), 4))


def generate_backup_codes(user, count=8):
    """Replace all backup codes; return plaintext codes ONCE (only hashes are stored)."""
    alphabet = BACKUP_CODE_ALPHABET
    plain_codes = [
        _format_backup_code("".join(secrets.choice(alphabet) for _ in range(12)))
        for _ in range(count)
    ]
    user.backup_codes.all().delete()
    BackupCode.objects.bulk_create(
        [BackupCode(user=user, code_hash=make_password(code)) for code in plain_codes]
    )
    return plain_codes


def normalize_backup_code(code):
    cleaned = "".join(ch for ch in str(code or "").upper() if ch.isalnum())
    return _format_backup_code(cleaned)


def consume_backup_code(user, code):
    normalized = normalize_backup_code(code)
    if len(normalized.replace("-", "")) != 12:
        return False
    for backup in user.backup_codes.filter(used_at__isnull=True):
        if check_password(normalized, backup.code_hash):
            backup.used_at = timezone.now()
            backup.save(update_fields=["used_at", "updated_at"])
            return True
    return False


def remaining_backup_codes(user):
    return user.backup_codes.filter(used_at__isnull=True).count()


# --------------------------------------------------------------------------- #
# Invitations
# --------------------------------------------------------------------------- #
def hash_token(raw_token):
    return hashlib.sha256(raw_token.encode()).hexdigest()


def create_invitation(email, role, invited_by):
    """Create a pending invitation, cancelling any prior pending invite for the email."""
    raw_token = secrets.token_urlsafe(32)
    platform = get_platform_setting()
    hours = platform.invite_expiry_hours or settings.INVITE_EXPIRY_HOURS
    AdminInvitation.objects.filter(email__iexact=email, status=AdminInvitation.Status.PENDING).update(
        status=AdminInvitation.Status.CANCELLED
    )
    invitation = AdminInvitation.objects.create(
        email=email,
        role=role,
        invited_by=invited_by,
        token_hash=hash_token(raw_token),
        expires_at=timezone.now() + timedelta(hours=hours),
    )
    return invitation, raw_token


def find_invitation_by_token(raw_token):
    if not raw_token:
        return None
    invitation = AdminInvitation.objects.filter(token_hash=hash_token(raw_token)).first()
    if invitation:
        invitation.sync_expiry()
    return invitation
