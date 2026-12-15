import pyotp
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts import services
from apps.accounts.crypto import encrypt_secret
from apps.accounts.models import AdminUser
from apps.audit.models import AuditLog
from apps.notifications.models import get_platform_setting
from apps.accounts.tests_auth import STRONG, make_user


def enable_totp(user):
    secret = pyotp.random_base32()
    user.totp_secret_enc = encrypt_secret(secret)
    user.totp_enabled = True
    user.save(update_fields=["totp_secret_enc", "totp_enabled", "updated_at"])
    return secret


def password_login(email, password=STRONG):
    client = APIClient()
    res = client.post("/api/v1/auth/login/", {"email": email, "password": password}, format="json")
    return client, res


def authed_client(user):
    _client, res = password_login(user.email)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
    return client


class TotpLoginTests(TestCase):
    def setUp(self):
        self.user = make_user("totp@webryxon.test")
        self.secret = enable_totp(self.user)

    def test_login_requires_second_factor(self):
        _client, res = password_login(self.user.email)
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data.get("requires_2fa"))
        self.assertNotIn("access", res.data)

    def test_verify_with_valid_code(self):
        _c, res = password_login(self.user.email)
        pre = res.data["pre_auth_token"]
        code = pyotp.TOTP(self.secret).now()
        verified = APIClient().post(
            "/api/v1/auth/login/verify-2fa/",
            {"pre_auth_token": pre, "code": code},
            format="json",
        )
        self.assertEqual(verified.status_code, 200, verified.content)
        self.assertIn("access", verified.data)
        self.assertTrue(AuditLog.objects.filter(action="auth.login").exists())

    def test_verify_with_wrong_code_fails_and_counts(self):
        _c, res = password_login(self.user.email)
        pre = res.data["pre_auth_token"]
        wrong = "000000" if pyotp.TOTP(self.secret).now() != "000000" else "111111"
        verified = APIClient().post(
            "/api/v1/auth/login/verify-2fa/",
            {"pre_auth_token": pre, "code": wrong},
            format="json",
        )
        self.assertEqual(verified.status_code, 401)
        self.user.refresh_from_db()
        self.assertGreaterEqual(self.user.failed_login_count, 1)

    def test_verify_requires_exactly_one_factor(self):
        _c, res = password_login(self.user.email)
        pre = res.data["pre_auth_token"]
        code = pyotp.TOTP(self.secret).now()
        verified = APIClient().post(
            "/api/v1/auth/login/verify-2fa/",
            {"pre_auth_token": pre, "code": code, "backup_code": "AAAA-BBBB-CCCC"},
            format="json",
        )
        self.assertEqual(verified.status_code, 400)

    def test_backup_code_login_and_single_use(self):
        codes = services.generate_backup_codes(self.user)
        _c, res = password_login(self.user.email)
        verified = APIClient().post(
            "/api/v1/auth/login/verify-2fa/",
            {"pre_auth_token": res.data["pre_auth_token"], "backup_code": codes[0]},
            format="json",
        )
        self.assertEqual(verified.status_code, 200, verified.content)

        _c2, res2 = password_login(self.user.email)
        reused = APIClient().post(
            "/api/v1/auth/login/verify-2fa/",
            {"pre_auth_token": res2.data["pre_auth_token"], "backup_code": codes[0]},
            format="json",
        )
        self.assertEqual(reused.status_code, 401)


class TotpEnrollmentTests(TestCase):
    def setUp(self):
        self.user = make_user("enroll@webryxon.test")

    def test_voluntary_setup_confirm_and_status(self):
        client = authed_client(self.user)
        setup = client.post("/api/v1/auth/2fa/setup/")
        self.assertEqual(setup.status_code, 200, setup.content)
        self.assertIn("otpauth://", setup.data["provisioning_uri"])
        self.assertTrue(setup.data["qr_png"].startswith("data:image/png;base64,"))
        secret = setup.data["secret_once"]
        self.assertTrue(secret)

        confirm = client.post(
            "/api/v1/auth/2fa/confirm/",
            {"code": pyotp.TOTP(secret).now()},
            format="json",
        )
        self.assertEqual(confirm.status_code, 200, confirm.content)
        self.assertEqual(len(confirm.data["backup_codes"]), 8)
        self.user.refresh_from_db()
        self.assertTrue(self.user.totp_enabled)
        self.assertTrue(AuditLog.objects.filter(action="2fa.enabled", actor=self.user).exists())

        status_res = client.get("/api/v1/auth/2fa/status/")
        self.assertTrue(status_res.data["enabled"])
        self.assertEqual(status_res.data["backup_codes_remaining"], 8)

    def test_setup_rejected_when_already_enabled(self):
        enable_totp(self.user)
        client = authed_client(self.user) if False else None
        # user now passes through the 2FA gate, so log in fully via verify:
        _c, res = password_login(self.user.email)
        client = APIClient()
        verified = client.post(
            "/api/v1/auth/login/verify-2fa/",
            {"pre_auth_token": res.data["pre_auth_token"], "code": pyotp.TOTP(services.user_totp_secret(self.user)).now()},
            format="json",
        )
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {verified.data['access']}")
        res_setup = client.post("/api/v1/auth/2fa/setup/")
        self.assertEqual(res_setup.status_code, 400)

    def test_confirm_with_wrong_code_rejected(self):
        client = authed_client(self.user)
        setup = client.post("/api/v1/auth/2fa/setup/")
        secret = setup.data["secret_once"]
        wrong = "000000" if pyotp.TOTP(secret).now() != "000000" else "111111"
        confirm = client.post("/api/v1/auth/2fa/confirm/", {"code": wrong}, format="json")
        self.assertEqual(confirm.status_code, 400)
        self.user.refresh_from_db()
        self.assertFalse(self.user.totp_enabled)


class ForcedEnrollmentTests(TestCase):
    def setUp(self):
        setting = get_platform_setting()
        setting.require_2fa = True
        setting.save(update_fields=["require_2fa", "updated_at"])
        self.user = make_user("forced@webryxon.test")

    def test_forced_setup_completes_login(self):
        _c, res = password_login(self.user.email)
        self.assertTrue(res.data.get("requires_setup"))
        pre = res.data["pre_auth_token"]

        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {pre}")
        setup = client.post("/api/v1/auth/2fa/setup/")
        self.assertEqual(setup.status_code, 200, setup.content)
        secret = setup.data["secret_once"]

        confirm = client.post(
            "/api/v1/auth/2fa/confirm/",
            {"code": pyotp.TOTP(secret).now()},
            format="json",
        )
        # confirm resolves the Bearer (pre-auth) token, not a body token
        self.assertEqual(confirm.status_code, 200, confirm.content)
        self.assertIn("access", confirm.data)
        self.assertEqual(len(confirm.data["backup_codes"]), 8)

    def test_disable_blocked_when_policy_requires_2fa(self):
        secret = enable_totp(self.user)
        _c, res = password_login(self.user.email)
        client = APIClient()
        verified = client.post(
            "/api/v1/auth/login/verify-2fa/",
            {"pre_auth_token": res.data["pre_auth_token"], "code": pyotp.TOTP(secret).now()},
            format="json",
        )
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {verified.data['access']}")
        res_disable = client.post(
            "/api/v1/auth/2fa/disable/",
            {"password": STRONG, "code": pyotp.TOTP(secret).now()},
            format="json",
        )
        self.assertEqual(res_disable.status_code, 403)


class DisableAndRegenerateTests(TestCase):
    def setUp(self):
        self.user = make_user("manage@webryxon.test")
        self.secret = enable_totp(self.user)
        self.codes = services.generate_backup_codes(self.user)
        _c, res = password_login(self.user.email)
        self.client = APIClient()
        verified = self.client.post(
            "/api/v1/auth/login/verify-2fa/",
            {"pre_auth_token": res.data["pre_auth_token"], "code": pyotp.TOTP(self.secret).now()},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {verified.data['access']}")

    def test_regenerate_backup_codes_invalidates_old(self):
        res = self.client.post(
            "/api/v1/auth/2fa/backup-codes/regenerate/",
            {"password": STRONG, "code": pyotp.TOTP(self.secret).now()},
            format="json",
        )
        self.assertEqual(res.status_code, 200, res.content)
        new_codes = res.data["backup_codes"]
        self.assertEqual(len(new_codes), 8)
        self.assertFalse(services.consume_backup_code(self.user, self.codes[0]))
        self.assertTrue(services.consume_backup_code(self.user, new_codes[0]))

    def test_disable_with_password_and_code(self):
        res = self.client.post(
            "/api/v1/auth/2fa/disable/",
            {"password": STRONG, "code": pyotp.TOTP(self.secret).now()},
            format="json",
        )
        self.assertEqual(res.status_code, 200, res.content)
        self.user.refresh_from_db()
        self.assertFalse(self.user.totp_enabled)
        self.assertEqual(self.user.backup_codes.count(), 0)
        self.assertTrue(AuditLog.objects.filter(action="2fa.disabled").exists())

    def test_disable_with_wrong_password_rejected(self):
        res = self.client.post(
            "/api/v1/auth/2fa/disable/",
            {"password": "Wrong!Passw0rd1", "code": pyotp.TOTP(self.secret).now()},
            format="json",
        )
        self.assertEqual(res.status_code, 400)
