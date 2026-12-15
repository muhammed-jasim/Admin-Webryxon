import re

import pyotp
from django.conf import settings
from django.core import mail
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.crypto import encrypt_secret
from apps.accounts.models import AdminUser, LoginAttempt
from apps.audit.models import AuditLog
from apps.notifications.models import get_platform_setting

STRONG = "Str0ng!Passw0rd2026"
STRONG2 = "An0ther!Passw0rd2026"


def make_user(email="admin@webryxon.test", password=STRONG, role=AdminUser.Role.ADMIN, **extra):
    return AdminUser.objects.create_user(
        email=email, password=password, full_name=extra.pop("full_name", "Test Admin"), role=role, **extra
    )


def login(client, email="admin@webryxon.test", password=STRONG):
    return client.post("/api/v1/auth/login/", {"email": email, "password": password}, format="json")


class LoginFlowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = make_user()

    def test_login_success_issues_access_and_httponly_cookie(self):
        res = login(self.client)
        self.assertEqual(res.status_code, 200, res.content)
        self.assertIn("access", res.data)
        self.assertNotIn("refresh", res.data)
        self.assertEqual(res.data["user"]["email"], self.user.email)
        cookie = res.cookies[settings.REFRESH_COOKIE_NAME]
        self.assertTrue(cookie["httponly"])
        self.assertEqual(cookie["path"], settings.REFRESH_COOKIE_PATH)
        self.assertTrue(AuditLog.objects.filter(action="auth.login", actor=self.user).exists())

    def test_me_with_access_token(self):
        access = login(self.client).data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        res = self.client.get("/api/v1/auth/me/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["user"]["email"], self.user.email)

    def test_me_without_token_is_401(self):
        self.assertEqual(self.client.get("/api/v1/auth/me/").status_code, 401)

    def test_no_public_registration_endpoint(self):
        res = self.client.post("/api/v1/auth/register/", {"email": "x@y.com"}, format="json")
        self.assertEqual(res.status_code, 404)

    def test_bad_password_401_and_audit(self):
        res = login(self.client, password="Wrong!Passw0rd1")
        self.assertEqual(res.status_code, 401)
        self.user.refresh_from_db()
        self.assertEqual(self.user.failed_login_count, 1)
        self.assertTrue(LoginAttempt.objects.filter(email=self.user.email, success=False).exists())
        self.assertTrue(AuditLog.objects.filter(action="auth.login_failed").exists())

    def test_unknown_email_generic_401(self):
        res = login(self.client, email="ghost@webryxon.test", password="Whatever!2026x")
        self.assertEqual(res.status_code, 401)
        self.assertEqual(res.data["detail"], "Invalid email or password.")

    def test_lockout_after_max_failures(self):
        for _ in range(settings.LOGIN_MAX_FAILURES):
            self.assertEqual(login(self.client, password="Wrong!Passw0rd1").status_code, 401)
        self.user.refresh_from_db()
        self.assertTrue(self.user.is_locked())
        res = login(self.client)  # correct password still locked
        self.assertEqual(res.status_code, 423)

    def test_inactive_user_cannot_login(self):
        self.user.is_active = False
        self.user.save(update_fields=["is_active"])
        self.assertEqual(login(self.client).status_code, 401)

    def test_refresh_rotates_and_old_refresh_is_blacklisted(self):
        res = login(self.client)
        old_refresh = res.cookies[settings.REFRESH_COOKIE_NAME].value
        refreshed = self.client.post(
            "/api/v1/auth/refresh/", HTTP_COOKIE=f"{settings.REFRESH_COOKIE_NAME}={old_refresh}"
        )
        self.assertEqual(refreshed.status_code, 200, refreshed.content)
        self.assertIn("access", refreshed.data)
        reused = self.client.post(
            "/api/v1/auth/refresh/", HTTP_COOKIE=f"{settings.REFRESH_COOKIE_NAME}={old_refresh}"
        )
        self.assertEqual(reused.status_code, 401)

    def test_logout_blacklists_refresh(self):
        res = login(self.client)
        access = res.data["access"]
        refresh_value = res.cookies[settings.REFRESH_COOKIE_NAME].value
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        out = self.client.post("/api/v1/auth/logout/")
        self.assertEqual(out.status_code, 200)
        self.assertTrue(AuditLog.objects.filter(action="auth.logout", actor=self.user).exists())
        reused = self.client.post(
            "/api/v1/auth/refresh/", HTTP_COOKIE=f"{settings.REFRESH_COOKIE_NAME}={refresh_value}"
        )
        self.assertEqual(reused.status_code, 401)

    def test_password_change(self):
        access = login(self.client).data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        bad = self.client.post(
            "/api/v1/auth/password/change/",
            {"current_password": "nope", "new_password": STRONG2},
            format="json",
        )
        self.assertEqual(bad.status_code, 400)
        ok = self.client.post(
            "/api/v1/auth/password/change/",
            {"current_password": STRONG, "new_password": STRONG2},
            format="json",
        )
        self.assertEqual(ok.status_code, 200, ok.content)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(STRONG2))
        self.assertTrue(AuditLog.objects.filter(action="auth.password_changed").exists())

    def test_weak_password_rejected(self):
        access = login(self.client).data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        res = self.client.post(
            "/api/v1/auth/password/change/",
            {"current_password": STRONG, "new_password": "123456"},
            format="json",
        )
        self.assertEqual(res.status_code, 400)


class PasswordResetFlowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = make_user()

    def test_forgot_is_generic_for_unknown_email(self):
        res = self.client.post("/api/v1/auth/password/forgot/", {"email": "ghost@x.com"}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(mail.outbox), 0)

    def test_full_reset_flow(self):
        res = self.client.post("/api/v1/auth/password/forgot/", {"email": self.user.email}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        match = re.search(r"/reset-password/([^/\s]+)/([^\s]+)", mail.outbox[0].body)
        self.assertIsNotNone(match, mail.outbox[0].body)
        uid, token = match.groups()
        bad = self.client.post(
            "/api/v1/auth/password/reset/",
            {"uid": uid, "token": "invalid", "new_password": STRONG2},
            format="json",
        )
        self.assertEqual(bad.status_code, 400)
        ok = self.client.post(
            "/api/v1/auth/password/reset/",
            {"uid": uid, "token": token, "new_password": STRONG2},
            format="json",
        )
        self.assertEqual(ok.status_code, 200, ok.content)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(STRONG2))


class InviteFlowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.super_admin = make_user("root@webryxon.test", role=AdminUser.Role.SUPER_ADMIN, full_name="Root")

    def _login_as(self, user):
        client = APIClient()
        res = client.post("/api/v1/auth/login/", {"email": user.email, "password": STRONG}, format="json")
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        return client

    def test_only_super_admin_can_invite(self):
        admin = make_user("admin2@webryxon.test")
        support = make_user("support@webryxon.test", role=AdminUser.Role.SUPPORT)
        for user in (admin, support):
            client = self._login_as(user)
            res = client.post("/api/v1/auth/invite/", {"email": "new@webryxon.test", "role": "admin"}, format="json")
            self.assertEqual(res.status_code, 403, (user.role, res.content))

    def test_invite_accept_flow_and_single_use(self):
        client = self._login_as(self.super_admin)
        res = client.post("/api/v1/auth/invite/", {"email": "new@webryxon.test", "role": "support"}, format="json")
        self.assertEqual(res.status_code, 201, res.content)
        self.assertEqual(len(mail.outbox), 1)
        match = re.search(r"/accept-invite/([^\s]+)", mail.outbox[0].body)
        self.assertIsNotNone(match, mail.outbox[0].body)
        raw_token = match.group(1).strip()

        verify = APIClient().get("/api/v1/auth/invite/verify/", {"token": raw_token})
        self.assertEqual(verify.status_code, 200)
        self.assertEqual(verify.data["role"], "support")

        accept = APIClient().post(
            "/api/v1/auth/invite/accept/",
            {"token": raw_token, "full_name": "New Support", "password": STRONG2},
            format="json",
        )
        self.assertEqual(accept.status_code, 201, accept.content)
        created = AdminUser.objects.get(email="new@webryxon.test")
        self.assertEqual(created.role, AdminUser.Role.SUPPORT)
        self.assertTrue(created.check_password(STRONG2))

        again = APIClient().post(
            "/api/v1/auth/invite/accept/",
            {"token": raw_token, "full_name": "Again", "password": STRONG2},
            format="json",
        )
        self.assertEqual(again.status_code, 400)

    def test_expired_invite_rejected(self):
        from django.utils import timezone
        from datetime import timedelta

        from apps.accounts import services

        invitation, raw_token = services.create_invitation("old@webryxon.test", "admin", self.super_admin)
        invitation.expires_at = timezone.now() - timedelta(minutes=1)
        invitation.save(update_fields=["expires_at"])
        res = APIClient().post(
            "/api/v1/auth/invite/accept/",
            {"token": raw_token, "full_name": "Old", "password": STRONG2},
            format="json",
        )
        self.assertEqual(res.status_code, 400)


class ExpireInvitationsCommandTests(TestCase):
    def test_command_expires_stale_pending_invites(self):
        from datetime import timedelta

        from django.utils import timezone

        from apps.accounts import services

        invitation, _raw = services.create_invitation("stale@webryxon.test", "admin", None)
        invitation.expires_at = timezone.now() - timedelta(minutes=1)
        invitation.save(update_fields=["expires_at"])
        call_command("expire_invitations")
        invitation.refresh_from_db()
        self.assertEqual(invitation.status, "expired")


class SeedAdminCommandTests(TestCase):
    def test_seed_admin_creates_super_and_is_idempotent(self):
        call_command("seed_admin", email="root@webryxon.test", password=STRONG, full_name="Root")
        user = AdminUser.objects.get(email="root@webryxon.test")
        self.assertEqual(user.role, AdminUser.Role.SUPER_ADMIN)
        self.assertTrue(user.is_superuser)
        self.assertTrue(user.check_password(STRONG))

        call_command("seed_admin", email="root@webryxon.test", password=STRONG2, full_name="Changed")
        user.refresh_from_db()
        self.assertTrue(user.check_password(STRONG))
        self.assertEqual(AdminUser.objects.filter(email="root@webryxon.test").count(), 1)


class PreAuthTokenTests(TestCase):
    def test_pre_auth_token_cannot_access_protected_endpoints(self):
        user = make_user("totp@webryxon.test")
        secret = pyotp.random_base32()
        user.totp_secret_enc = encrypt_secret(secret)
        user.totp_enabled = True
        user.save()
        res = login(APIClient(), email="totp@webryxon.test")
        self.assertTrue(res.data.get("requires_2fa"))
        self.assertNotIn("access", res.data)
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['pre_auth_token']}")
        self.assertEqual(client.get("/api/v1/auth/me/").status_code, 401)
