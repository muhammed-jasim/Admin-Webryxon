"""Plan push-to-product (ERP write-back) tests."""
from decimal import Decimal
from unittest.mock import patch

from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import AdminUser
from apps.accounts.tests_auth import STRONG, make_user
from apps.audit.models import AuditLog
from apps.plans.models import Plan
from apps.products.tests import make_product


class PushFakeAdapter:
    def __init__(self, product):
        self.product = product
        self.calls = []

    def update_plan(self, external_id, **payload):
        self.calls.append({"external_id": str(external_id), **payload})
        return {
            "id": int(external_id),
            "code": "business",
            "name": payload.get("name", "Business"),
            "tagline": payload.get("tagline", ""),
            "monthly_price": payload.get("monthly_price"),
            "yearly_price": payload.get("yearly_price"),
            "limits": payload.get("limits") or {},
            "highlights": payload.get("highlights") or [],
            "sort_order": payload.get("sort_order", 0),
            "features": {},
        }


class PlanPushTests(TestCase):
    def setUp(self):
        self.admin = make_user("admin@webryxon.test", full_name="Admin")
        self.support = make_user("support@webryxon.test", role=AdminUser.Role.SUPPORT, full_name="Support")
        self.product = make_product()
        self.plan = Plan.objects.create(
            product=self.product, code="business", name="Business",
            external_id="2", monthly_price=Decimal("999.00"),
            limits={"max_users": 6}, sort_order=2,
        )

    def _client_for(self, user):
        client = APIClient()
        res = client.post("/api/v1/auth/login/", {"email": user.email, "password": STRONG}, format="json")
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        return client

    def test_push_to_product_writes_back_and_audits(self):
        self.plan.monthly_price = Decimal("1299.00")
        self.plan.save(update_fields=["monthly_price"])
        fake = PushFakeAdapter(self.product)
        client = self._client_for(self.admin)
        with patch("apps.plans.views.get_adapter", return_value=fake):
            res = client.post(f"/api/v1/plans/{self.plan.pk}/push-to-product/", {}, format="json")
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(fake.calls[0]["external_id"], "2")
        self.assertEqual(fake.calls[0]["monthly_price"], "1299.00")
        self.assertEqual(str(res.data["monthly_price"]), "1299.00")
        self.assertTrue(
            AuditLog.objects.filter(action="plan.push_to_product", target_id=str(self.plan.pk)).exists()
        )

    def test_push_without_external_id_is_400(self):
        orphan = Plan.objects.create(product=self.product, code="orphan", name="Orphan")
        client = self._client_for(self.admin)
        res = client.post(f"/api/v1/plans/{orphan.pk}/push-to-product/", {}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_support_cannot_push(self):
        client = self._client_for(self.support)
        res = client.post(f"/api/v1/plans/{self.plan.pk}/push-to-product/", {}, format="json")
        self.assertEqual(res.status_code, 403)
