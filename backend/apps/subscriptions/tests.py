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
