"""Audit helper: log_action() is called from views/services for every admin action."""
import logging

from django.db import DatabaseError

from .models import AuditLog

logger = logging.getLogger(__name__)

_SECRET_KEYS = {"password", "new_password", "token", "api_key", "totp_secret", "secret", "code", "backup_code", "refresh", "access"}


def client_ip(request):
    if request is None:
        return ""
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    return (request.META.get("REMOTE_ADDR", "") or "")[:64]


def _sanitize(payload):
    if not isinstance(payload, dict):
        return {}
    return {k: v for k, v in payload.items() if k.lower() not in _SECRET_KEYS}


def log_action(
    actor=None,
    *,
    action,
    target_type,
    target_id="",
    before=None,
    after=None,
    request=None,
    product_slug="",
    actor_email="",
):
    """Create an immutable AuditLog row. Never raises into the request path."""
    try:
        is_real_actor = bool(actor is not None and getattr(actor, "is_authenticated", False))
        return AuditLog.objects.create(
            actor=actor if is_real_actor else None,
            actor_email=actor_email or (getattr(actor, "email", "") if is_real_actor else ""),
            actor_role=(getattr(actor, "role", "") if is_real_actor else ""),
            action=action[:80],
            target_type=target_type[:60],
            target_id=str(target_id or "")[:64],
            product_slug=(product_slug or "")[:50],
            ip_address=client_ip(request),
            user_agent=((request.META.get("HTTP_USER_AGENT", "") if request else "") or "")[:255],
            before=_sanitize(before),
            after=_sanitize(after),
        )
    except DatabaseError:
        logger.exception("Failed to write audit log for action=%s", action)
        return None
