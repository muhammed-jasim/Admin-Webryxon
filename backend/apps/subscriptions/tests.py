from copy import deepcopy
from unittest.mock import patch

from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import AdminUser
from apps.accounts.tests_auth import STRONG, make_user
from apps.audit.models import AuditLog
from apps.plans.models import Plan
from apps.products.adapters.base import ProductUpstreamError
from apps.products.models import Product
from apps.products.tests import ACCOUNT_PAYLOAD, PLAN_PAYLOAD, FakeERPAdapter, make_product
from apps.products.services import sync_product
from apps.subscriptions.models import Tenant


class SuspendingFakeAdapter(FakeERPAdapter):
    def suspend_account(self, external_id, **payload):
        payload_account = deepcopy(ACCOUNT_PAYLOAD)
        payload_account["subscription"]["status"] = "suspended"
        return payload_account

    def change_plan(self, external_id, **payload):
        payload_account = deepcopy(ACCOUNT_PAYLOAD)
        payload_account["subscription"]["plan_code"] = payload.get("plan_code", "business")
        payload_account["subscription"]["effective_plan_code"] = payload.get("plan_code", "business")
        payload_account["subscription"]["status"] = payload.get("status", "active")
        return payload_account


class DownFakeAdapter(FakeERPAdapter):
    def suspend_account(self, external_id, **payload):
        raise ProductUpstreamError("Webhook ERP down (test).")


class TenantApiTests(TestCase):
    def setUp(self):
        self.super_admin = make_user("root@webryxon.test", role=AdminUser.Role.SUPER_ADMIN, full_name="Root")
        self.admin = make_user("admin@webryxon.test", full_name="Admin")
        self.support = make_user("support@webryxon.test", role=AdminUser.Role.SUPPORT, full_name="Support")
        self.product = make_product()
        with patch("apps.products.services.get_adapter", return_value=FakeERPAdapter(self.product)):
            sync_product(self.product)
        self.tenant = Tenant.objects.get(product=self.product, external_id="101")

    def _client_for(self, user):
        client = APIClient()
        res = client.post("/api/v1/auth/login/", {"email": user.email, "password": STRONG}, format="json")
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        return client

    def test_list_search_filter_and_pagination_shape(self):
        client = self._client_for(self.support)
        res = client.get("/api/v1/tenants/", {"product": "erp", "search": "asha"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["count"], 1)
        self.assertEqual(res.data["results"][0]["name"], "Tea Point")
        self.assertEqual(res.data["results"][0]["subscription"]["plan_code"], "business")

        empty = client.get("/api/v1/tenants/", {"product": "erp", "search": "nomatch"})
        self.assertEqual(empty.data["count"], 0)

    def test_suspend_writes_through_and_audits(self):
        client = self._client_for(self.admin)
        with patch("apps.subscriptions.views.get_adapter", return_value=SuspendingFakeAdapter(self.product)):
            res = client.post(f"/api/v1/tenants/{self.tenant.pk}/suspend/", {"notes": "payment pending"}, format="json")
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.data["subscription"]["status"], "suspended")
        self.tenant.refresh_from_db()
        self.assertFalse(self.tenant.is_active)
        self.assertTrue(
            AuditLog.objects.filter(action="tenant.suspend", target_id=str(self.tenant.pk)).exists()
        )

        detail = self._client_for(self.support).get(f"/api/v1/tenants/{self.tenant.pk}/")
        self.assertTrue(any(e["action"] == "tenant.suspend" for e in detail.data["recent_activity"]))

    def test_suspend_upstream_error_surfaces_and_keeps_mirror(self):
        client = self._client_for(self.admin)
        with patch("apps.subscriptions.views.get_adapter", return_value=DownFakeAdapter(self.product)):
            res = client.post(f"/api/v1/tenants/{self.tenant.pk}/suspend/", {}, format="json")
        self.assertEqual(res.status_code, 502)
        self.tenant.refresh_from_db()
        self.assertEqual(self.tenant.subscription.status, "active")

    def test_support_cannot_suspend(self):
        client = self._client_for(self.support)
        res = client.post(f"/api/v1/tenants/{self.tenant.pk}/suspend/", {}, format="json")
        self.assertEqual(res.status_code, 403)

    def test_change_plan_action(self):
        Plan.objects.create(product=self.product, code="pro", name="Pro", sort_order=3)
        client = self._client_for(self.admin)
        with patch("apps.subscriptions.views.get_adapter", return_value=SuspendingFakeAdapter(self.product)):
            res = client.post(
                f"/api/v1/tenants/{self.tenant.pk}/change-plan/",
                {"plan_code": "pro", "status": "active"},
                format="json",
            )
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.data["subscription"]["plan_code"], "pro")

    def test_bulk_suspend(self):
        Plan.objects.create(product=self.product, code="pro", name="Pro", sort_order=3)
        client = self._client_for(self.admin)
        with patch("apps.subscriptions.views.get_adapter", return_value=SuspendingFakeAdapter(self.product)):
            res = client.post(
                "/api/v1/tenants/bulk/",
                {"ids": [self.tenant.pk], "action": "suspend", "params": {"notes": "bulk"}},
                format="json",
            )
        self.assertEqual(res.status_code, 200, res.content)
        self.assertTrue(res.data["results"][0]["ok"])

    def test_csv_export(self):
        client = self._client_for(self.support)
        res = client.get("/api/v1/tenants/export/", {"product": "erp"})
        self.assertEqual(res.status_code, 200)
        body = b"".join(res.streaming_content).decode()
        self.assertIn("external_id,game".replace("game", "name"), body.splitlines()[0])
        self.assertIn("Tea Point", body)
        self.assertTrue(AuditLog.objects.filter(action="tenant.export_csv").exists())

    def test_dashboard_stats(self):
        client = self._client_for(self.support)
        res = client.get("/api/v1/dashboard/stats/", {"product": "erp"})
        self.assertEqual(res.status_code, 200, res.content)
        data = res.json()
        self.assertEqual(data["total_tenants"], 1)
        self.assertEqual(data["active_subscriptions"], 1)
        self.assertEqual(data["new_signups"]["last_30d"], 1)
        self.assertEqual(data["plan_distribution"][0]["plan_code"], "business")
        self.assertEqual(data["products"][0]["slug"], "erp")
        self.assertEqual(len(data["signups_series"]), 30)

    def test_dashboard_requires_auth(self):
        res = APIClient().get("/api/v1/dashboard/stats/")
        self.assertEqual(res.status_code, 401)


USERS_PAYLOAD = [
    {
        "id": 501, "full_name": "Asha Owner", "email": "asha@teapoint.test",
        "phone": "9999999999", "role": "admin", "is_account_owner": True,
        "is_active": True, "custom_role_name": "",
        "last_login_at": "2026-12-10T09:00:00Z", "created_at": "2026-11-01T10:00:00Z",
    },
    {
        "id": 502, "full_name": "Bilal Staff", "email": "bilal@teapoint.test",
        "phone": "", "role": "staff", "is_account_owner": False,
        "is_active": True, "custom_role_name": "Cashier",
        "last_login_at": None, "created_at": "2026-11-02T10:00:00Z",
    },
]


def full_account_payload(**overrides):
    payload = deepcopy(ACCOUNT_PAYLOAD)
    payload.update(
        {
            "owner_id": 501,
            "phone": "08012345678",
            "address": "12 MG Road",
            "tax_number": "29ABCDE1234F1Z5",
            "state": "Karnataka",
            "country_code": "IN",
            "currency_code": "INR",
            "is_active": True,
            "plan_prices": {"plan_code": "business", "monthly_price": "999.00", "yearly_price": "9990.00"},
            "users": deepcopy(USERS_PAYLOAD),
        }
    )
    payload.update(overrides)
    return payload


class GodFakeAdapter(FakeERPAdapter):
    """ERP Phase-1b god-mode fake: detail/update/users/password."""

    def __init__(self, product):
        super().__init__(product)
        self.reset_calls = []

    def get_account(self, external_id):
        return full_account_payload()

    def update_account(self, external_id, **payload):
        return full_account_payload(**payload)

    def list_account_users(self, external_id, **filters):
        return {"count": len(USERS_PAYLOAD), "results": deepcopy(USERS_PAYLOAD)}

    def set_account_user_active(self, external_id, user_external_id, **payload):
        user = deepcopy(next(u for u in USERS_PAYLOAD if str(u["id"]) == str(user_external_id)))
        user["is_active"] = payload["is_active"]
        return user

    def reset_account_user_password(self, external_id, user_external_id, **payload):
        self.reset_calls.append({"user_external_id": str(user_external_id), **payload})
        user = next(u for u in USERS_PAYLOAD if str(u["id"]) == str(user_external_id))
        return {"id": user["id"], "email": user["email"], "detail": "Password updated for this user."}


class TenantGodApiTests(TestCase):
    def setUp(self):
        self.super_admin = make_user("root@webryxon.test", role=AdminUser.Role.SUPER_ADMIN, full_name="Root")
        self.admin = make_user("admin@webryxon.test", full_name="Admin")
        self.support = make_user("support@webryxon.test", role=AdminUser.Role.SUPPORT, full_name="Support")
        self.product = make_product()
        with patch("apps.products.services.get_adapter", return_value=FakeERPAdapter(self.product)):
            sync_product(self.product)
        from apps.subscriptions.models import Tenant

        self.tenant = Tenant.objects.get(product=self.product, external_id="101")

    def _client_for(self, user):
        client = APIClient()
        res = client.post("/api/v1/auth/login/", {"email": user.email, "password": STRONG}, format="json")
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        return client

    def _refresh_users(self, client):
        with patch("apps.subscriptions.views.get_adapter", return_value=GodFakeAdapter(self.product)):
            res = client.post(f"/api/v1/tenants/{self.tenant.pk}/refresh/", {}, format="json")
        self.assertEqual(res.status_code, 200, res.content)
        return res

    def test_refresh_populates_full_detail_plan_users(self):
        client = self._client_for(self.admin)
        res = self._refresh_users(client)
        self.assertEqual(res.data["tax_number"], "29ABCDE1234F1Z5")
        self.assertEqual(res.data["plan_detail"]["code"], "business")
        self.assertEqual(res.data["plan_detail"]["name"], "Business")
        self.assertEqual(len(res.data["company_users"]), 2)
        self.assertTrue(res.data["company_users"][0]["is_account_owner"])

        detail = self._client_for(self.support).get(f"/api/v1/tenants/{self.tenant.pk}/")
        self.assertEqual(detail.data["plan_detail"]["code"], "business")
        self.assertEqual(len(detail.data["company_users"]), 2)

    def test_users_endpoint_live_fetches_on_miss(self):
        from apps.subscriptions.models import TenantUser

        self.assertEqual(TenantUser.objects.count(), 0)
        client = self._client_for(self.support)
        with patch("apps.subscriptions.views.get_adapter", return_value=GodFakeAdapter(self.product)):
            res = client.get(f"/api/v1/tenants/{self.tenant.pk}/users/")
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(len(res.data), 2)
        self.assertEqual(res.data[1]["email"], "bilal@teapoint.test")
        self.assertEqual(res.data[1]["custom_role_name"], "Cashier")
        self.assertEqual(TenantUser.objects.count(), 2)

    def test_update_profile_writes_through_and_audits(self):
        client = self._client_for(self.admin)
        with patch("apps.subscriptions.views.get_adapter", return_value=GodFakeAdapter(self.product)):
            res = client.post(
                f"/api/v1/tenants/{self.tenant.pk}/update-profile/",
                {"name": "Tea Point Deluxe", "owner_phone": "9800000000"},
                format="json",
            )
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.data["name"], "Tea Point Deluxe")
        self.tenant.refresh_from_db()
        self.assertEqual(self.tenant.name, "Tea Point Deluxe")
        self.assertTrue(
            AuditLog.objects.filter(action="tenant.update_profile", target_id=str(self.tenant.pk)).exists()
        )

    def test_set_user_active(self):
        client = self._client_for(self.admin)
        res = self._refresh_users(client)
        staff_mirror_id = next(u["id"] for u in res.data["company_users"] if u["email"] == "bilal@teapoint.test")
        with patch("apps.subscriptions.views.get_adapter", return_value=GodFakeAdapter(self.product)):
            res = client.post(
                f"/api/v1/tenants/{self.tenant.pk}/users/{staff_mirror_id}/set-active/",
                {"is_active": False}, format="json",
            )
        self.assertEqual(res.status_code, 200, res.content)
        self.assertFalse(res.data["is_active"])
        self.assertTrue(
            AuditLog.objects.filter(action="tenant.user_set_active", target_id=str(staff_mirror_id)).exists()
        )

    def test_reset_password_writes_through_and_never_audits_password(self):
        client = self._client_for(self.admin)
        res = self._refresh_users(client)
        staff_mirror_id = next(u["id"] for u in res.data["company_users"] if u["email"] == "bilal@teapoint.test")
        fake = GodFakeAdapter(self.product)
        with patch("apps.subscriptions.views.get_adapter", return_value=fake):
            res = client.post(
                f"/api/v1/tenants/{self.tenant.pk}/users/{staff_mirror_id}/reset-password/",
                {"new_password": "BrandNewPass99!"}, format="json",
            )
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(fake.reset_calls[0]["new_password"], "BrandNewPass99!")
        self.assertEqual(fake.reset_calls[0]["user_external_id"], "502")
        log = AuditLog.objects.filter(action="tenant.user_reset_password").latest("pk")
        self.assertNotIn("BrandNewPass99!", str(log.after))
        self.assertNotIn("new_password", str(log.after))

    def test_users_endpoint_surfaces_upstream_error_when_mirror_empty(self):
        class DownUsersAdapter(GodFakeAdapter):
            def list_account_users(self, external_id, **filters):
                raise ProductUpstreamError("ERP users endpoint down (test).")

        client = self._client_for(self.admin)
        with patch("apps.subscriptions.views.get_adapter", return_value=DownUsersAdapter(self.product)):
            res = client.get(f"/api/v1/tenants/{self.tenant.pk}/users/")
        self.assertEqual(res.status_code, 502)
        self.assertIn("down", res.data["detail"])

    def test_support_cannot_update_profile_or_reset_password(self):
        client = self._client_for(self.support)
        res = client.post(
            f"/api/v1/tenants/{self.tenant.pk}/update-profile/",
            {"name": "Nope"}, format="json",
        )
        self.assertEqual(res.status_code, 403)
        res = client.post(
            f"/api/v1/tenants/{self.tenant.pk}/users/1/reset-password/",
            {"new_password": "BrandNewPass99!"}, format="json",
        )
        self.assertEqual(res.status_code, 403)


class PlanRenewalFakeAdapter(GodFakeAdapter):
    def __init__(self, product):
        super().__init__(product)
        self.captured = None

    def change_plan(self, external_id, **payload):
        self.captured = dict(payload)
        account = full_account_payload()
        account["subscription"]["plan_code"] = payload.get("plan_code", "business")
        account["subscription"]["effective_plan_code"] = payload.get("plan_code", "business")
        account["subscription"]["status"] = payload.get("status", "active")
        if payload.get("renewal_date"):
            account["subscription"]["renewal_date"] = str(payload["renewal_date"])
        return account

    def set_extra_users(self, external_id, **payload):
        self.captured = dict(payload)
        account = full_account_payload()
        extra = int(payload.get("extra_users", 0))
        account["subscription"]["extra_users"] = extra
        account["subscription"]["limits"]["base_max_users"] = 6
        account["subscription"]["limits"]["extra_users"] = extra
        account["subscription"]["limits"]["max_users"] = 6 + extra
        return account


class ExpiryAndRenewalTests(TestCase):
    def setUp(self):
        from datetime import timedelta

        from django.utils import timezone

        self.today = timezone.localdate()
        self.admin = make_user("admin@webryxon.test", full_name="Admin")
        self.product = make_product()
        with patch("apps.products.services.get_adapter", return_value=FakeERPAdapter(self.product)):
            sync_product(self.product)
        from apps.subscriptions.models import Tenant

        self.tenant = Tenant.objects.get(product=self.product, external_id="101")
        self.sub = self.tenant.subscription

    def _client(self):
        client = APIClient()
        res = client.post("/api/v1/auth/login/", {"email": self.admin.email, "password": STRONG}, format="json")
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        return client

    def _set_renewal(self, days_offset):
        from datetime import timedelta

        self.sub.renewal_date = self.today + timedelta(days=days_offset)
        self.sub.save(update_fields=["renewal_date", "updated_at"])

    def test_expiry_status_fields_active_expiring_expired(self):
        from datetime import timedelta

        client = self._client()
        self._set_renewal(30)
        sub = client.get(f"/api/v1/tenants/{self.tenant.pk}/").data["subscription"]
        self.assertEqual(sub["expiry_status"], "active")
        self.assertEqual(sub["days_to_expiry"], 30)
        self.assertEqual(sub["expiry_date"], (self.today + timedelta(days=30)).isoformat())

        self._set_renewal(3)
        sub = client.get(f"/api/v1/tenants/{self.tenant.pk}/").data["subscription"]
        self.assertEqual(sub["expiry_status"], "expiring")
        self.assertEqual(sub["days_to_expiry"], 3)

        self._set_renewal(-2)
        sub = client.get(f"/api/v1/tenants/{self.tenant.pk}/").data["subscription"]
        self.assertEqual(sub["expiry_status"], "expired")

    def test_trial_expired_status_counts_as_expired(self):
        from datetime import timedelta

        from apps.subscriptions.models import Subscription

        self.sub.status = Subscription.Status.TRIAL_EXPIRED
        self.sub.renewal_date = self.today + timedelta(days=30)
        self.sub.save(update_fields=["status", "renewal_date", "updated_at"])
        sub = self._client().get(f"/api/v1/tenants/{self.tenant.pk}/").data["subscription"]
        self.assertEqual(sub["expiry_status"], "expired")

    def test_expiry_filter(self):
        client = self._client()
        self._set_renewal(3)
        self.assertEqual(client.get("/api/v1/tenants/", {"expiry": "expiring"}).data["count"], 1)
        self.assertEqual(client.get("/api/v1/tenants/", {"expiry": "active"}).data["count"], 0)
        self.assertEqual(client.get("/api/v1/tenants/", {"expiry": "expired"}).data["count"], 0)

        self._set_renewal(-1)
        self.assertEqual(client.get("/api/v1/tenants/", {"expiry": "expired"}).data["count"], 1)
        self.assertEqual(client.get("/api/v1/tenants/", {"expiry": "expiring"}).data["count"], 0)

        self._set_renewal(90)
        self.assertEqual(client.get("/api/v1/tenants/", {"expiry": "active"}).data["count"], 1)

    def test_change_plan_records_expiry_in_audit_history(self):
        client = self._client()
        fake = PlanRenewalFakeAdapter(self.product)
        with patch("apps.subscriptions.views.get_adapter", return_value=fake):
            res = client.post(
                f"/api/v1/tenants/{self.tenant.pk}/change-plan/",
                {"plan_code": "pro", "status": "active", "renewal_date": "2027-03-15"},
                format="json",
            )
        self.assertEqual(res.status_code, 200, res.content)
        # View must hand the adapter an ISO string, not a date object
        # (regression: "Object of type date is not JSON serializable").
        self.assertIsInstance(fake.captured["renewal_date"], str)
        self.assertEqual(fake.captured["renewal_date"], "2027-03-15")
        self.assertEqual(res.data["subscription"]["renewal_date"], "2027-03-15")
        log = AuditLog.objects.filter(action="tenant.change_plan", target_id=str(self.tenant.pk)).latest("pk")
        self.assertEqual(log.after["renewal_date"], "2027-03-15")
        self.assertEqual(log.after["plan_code"], "pro")
        self.assertIn("renewal_date", log.before)

    def test_set_extra_users_writes_through_and_audits(self):
        client = self._client()
        fake = PlanRenewalFakeAdapter(self.product)
        with patch("apps.subscriptions.views.get_adapter", return_value=fake):
            res = client.post(
                f"/api/v1/tenants/{self.tenant.pk}/set-extra-users/",
                {"extra_users": 3, "notes": "Paid extra seats"},
                format="json",
            )
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(fake.captured["extra_users"], 3)
        self.assertEqual(res.data["subscription"]["extra_users"], 3)
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.extra_users, 3)
        log = AuditLog.objects.filter(action="tenant.set_extra_users", target_id=str(self.tenant.pk)).latest("pk")
        self.assertEqual(log.before["extra_users"], 0)
        self.assertEqual(log.after["extra_users"], 3)

    def test_set_extra_users_validation_and_permissions(self):
        client = self._client()
        res = client.post(
            f"/api/v1/tenants/{self.tenant.pk}/set-extra-users/",
            {"extra_users": -2},
            format="json",
        )
        self.assertEqual(res.status_code, 400)

        support = make_user("support2@webryxon.test", role=AdminUser.Role.SUPPORT, full_name="Support 2")
        support_client = APIClient()
        login = support_client.post("/api/v1/auth/login/", {"email": support.email, "password": STRONG}, format="json")
        support_client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        res = support_client.post(
            f"/api/v1/tenants/{self.tenant.pk}/set-extra-users/",
            {"extra_users": 2},
            format="json",
        )
        self.assertEqual(res.status_code, 403)
