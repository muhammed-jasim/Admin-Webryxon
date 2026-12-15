"""Transactional emails for invites and password resets (console backend in dev)."""
from django.conf import settings
from django.core.mail import send_mail
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode

from django.contrib.auth.tokens import PasswordResetTokenGenerator


def send_invite_email(invitation, raw_token):
    url = f"{settings.FRONTEND_URL}/accept-invite/{raw_token}"
    subject = "You're invited to the Webryxon Admin Panel"
    body = (
        f"Hello,\n\n"
        f"You have been invited to join the Webryxon Admin Panel as {invitation.get_role_display()}.\n\n"
        f"Set your password using this one-time link (expires {invitation.expires_at.isoformat()}):\n{url}\n\n"
        f"If you did not expect this invitation, ignore this email.\n"
    )
    send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, [invitation.email], fail_silently=True)


def send_password_reset_email(user):
    token = PasswordResetTokenGenerator().make_token(user)
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    url = f"{settings.FRONTEND_URL}/reset-password/{uid}/{token}"
    subject = "Reset your Webryxon Admin password"
    body = (
        f"Hello {user.full_name},\n\n"
        f"A password reset was requested for your Webryxon Admin account.\n\n"
        f"Reset it here:\n{url}\n\n"
        f"If you did not request this, ignore this email — your password is unchanged.\n"
    )
    send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, [user.email], fail_silently=True)
    return uid, token
