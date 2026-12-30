from decimal import Decimal
from unittest.mock import patch

from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import AdminUser
from apps.accounts.tests_auth import STRONG, make_user
from apps.plans.models import Plan
from apps.products.adapters.base import ProductUpstreamError
from apps.products.models import Product
from apps.products.services import sync_product
from apps.subscriptions.models import Subscription, Tenant

PLAN_PAYLOAD = {
    "id": 2,
    "code": "business",
    "name": "Business",
    "tagline": "For growing shops",
    "monthly_price": None,
    "yearly_price": None,
    "limits": {"max_users": 6, "max_products": None},
    "highlights": ["All reports"],
    "sort_order": 2,
    "features": {"basic_erp": True, "all_reports": True, "audit_log": False},
}

ACCOUNT_PAYLOAD = {
    "id": 101,
    "name": "Tea Point",
    "industry_profile_code": "snack",
    "industry_profile": "Snack Shop",
    "industry_subtype": "",
    "owner_name": "Asha Owner",
    "owner_email": "asha@teapoint.test",
    "owner_phone": "9999999999",
    "created_at": "2026-12-01T10:00:00Z",
    "is_onboarded": True,
    "usage": {"users_used": 3, "active_users": 2, "pending_invites": 1, "products_used": 42},
    "subscription": {
        "plan_code": "business",
        "plan_name": "Business",
        "effective_plan_code": "business",
        "effective_plan_name": "Business",
        "status": "active",
        "trial_start": "2026-11-24T10:00:00Z",
        "trial_end": "2026-12-01T10:00:00Z",
        "trial_days_left": 0,
        "is_trial_last_day": False,
        "plan_start": "2026-12-01T10:00:00Z",
        "renewal_date": "2027-01-01",
        "features": {"basic_erp": True},
        "limits": {"max_users": 6},
        "usage": {"users_used": 3, "users_limit": 6, "products_used": 42, "products_limit": None},
    },
}


class FakeERPAdapter:
    def __init__(self, product):
        self.product = product

    def list_accounts(self, **filters):
        return {"count": 1, "accounts": [ACCOUNT_PAYLOAD], "plans": [PLAN_PAYLOAD]}

    def health_check(self):
        return True, "ERP health endpoint responded 200."


def make_product(**overrides):
    defaults = {
        "name": "Webryxon ERP",
        "slug": "erp",
        "base_url": "https://webryxon-erp.onrender.com/api/platform/v1",
        "adapter_key": "erp",
    }
    defaults.update(overrides)
    return Product.objects.create(**defaults)


class SyncServiceTests(TestCase):
    def setUp(self):
        self.product = make_product()

    def test_sync_mirrors_plans_tenants_subscriptions(self):
        with patch("apps.products.services.get_adapter", return_value=FakeERPAdapter(self.product)):
            counts = sync_product(self.product)
        self.assertEqual(counts["tenants_upserted"], 1)
        plan = Plan.objects.get(product=self.product, code="business")
        self.assertEqual(plan.feature_rows.filter(feature_key="all_reports", is_enabled=True).count(), 1)
        self.assertEqual(plan.feature_rows.filter(feature_key="audit_log", is_enabled=False).count(), 1)
        tenant = Tenant.objects.get(product=self.product, external_id="101")
        self.assertEqual(tenant.owner_email, "asha@teapoint.test")
        sub = Subscription.objects.get(tenant=tenant)
        self.assertEqual(sub.status, "active")
        self.assertEqual(sub.plan.code, "business")
        self.assertEqual(str(sub.renewal_date), "2027-01-01")
        self.product.refresh_from_db()
        self.assertEqual(self.product.health_status, "healthy")
        self.assertIsNotNone(self.product.last_synced_at)

    def test_sync_is_idempotent_and_preserves_local_price(self):
        local = Plan.objects.create(
            product=self.product, code="business", name="Business", monthly_price=Decimal("999.00")
        )
        with patch("apps.products.services.get_adapter", return_value=FakeERPAdapter(self.product)):
            sync_product(self.product)
            sync_product(self.product)
        self.assertEqual(Tenant.objects.filter(product=self.product).count(), 1)
        local.refresh_from_db()
        # ERP sends monthly_price=null, so the Admin-set price survives syncs.
        self.assertEqual(local.monthly_price, Decimal("999.00"))

    def test_seed_erp_product_command_creates_and_updates(self):
        call_command("seed_erp_product", base_url="https://example.test/api/platform/v1", api_key="key-12345678")
        product = Product.objects.get(slug="erp")
        self.assertEqual(product.base_url, "https://example.test/api/platform/v1")
        self.assertTrue(product.has_api_key)
        self.assertNotIn("key-12345678", product.api_key_enc)
        call_command("seed_erp_product", base_url="https://example.test/api/platform/v1", api_key="key-12345678")
        self.assertEqual(Product.objects.filter(slug="erp").count(), 1)

    def test_seed_creates_production_and_test_servers(self):
        call_command(
            "seed_erp_product",
            base_url="https://example.test/api/platform/v1",
            api_key="prod-key-12345678",
            test_base_url="http://127.0.0.1:8002/api/platform/v1",
        )
        prod = Product.objects.get(slug="erp")
        test = Product.objects.get(slug="erp-test")
        self.assertEqual(prod.environment, Product.Environment.PRODUCTION)
        self.assertEqual(test.environment, Product.Environment.TEST)
        self.assertEqual(test.base_url, "http://127.0.0.1:8002/api/platform/v1")
        self.assertTrue(test.has_api_key)  # falls back to the shared local key
        self.assertNotEqual(prod.base_url, test.base_url)
        # Idempotent for the test row too.
        call_command("seed_erp_product", test_base_url="http://127.0.0.1:8002/api/platform/v1")
        self.assertEqual(Product.objects.filter(slug="erp-test").count(), 1)


class ProductApiTests(TestCase):
    def setUp(self):
        self.super_admin = make_user("root@webryxon.test", role=AdminUser.Role.SUPER_ADMIN, full_name="Root")
        self.admin = make_user("admin@webryxon.test", full_name="Admin")
        self.support = make_user("support@webryxon.test", role=AdminUser.Role.SUPPORT, full_name="Support")
        self.product = make_product()
        self.product.set_api_key("super-secret-key-1234")
        self.product.save()

    def _client_for(self, user):
        client = APIClient()
        res = client.post("/api/v1/auth/login/", {"email": user.email, "password": STRONG}, format="json")
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        return client

    def test_api_key_masked_never_plaintext(self):
        client = self._client_for(self.support)
        res = client.get("/api/v1/products/erp/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["api_key_masked"], "••••1234")
        self.assertTrue(res.data["has_api_key"])
        self.assertNotIn("api_key", {k: v for k, v in res.data.items() if k == "api_key" and v})
        self.assertNotIn("super-secret-key-1234", str(res.data))

    def test_only_super_can_create_rotate_and_update(self):
        for user, role_name in ((self.admin, "admin"), (self.support, "support")):
            client = self._client_for(user)
            create = client.post(
                "/api/v1/products/", {"name": "X", "slug": "x1", "adapter_key": "erp"}, format="json"
            )
            self.assertEqual(create.status_code, 403, (role_name, create.content))
            rotate = client.post(
                "/api/v1/products/erp/rotate-api-key/", {"api_key": "another-secret-99"}, format="json"
            )
            self.assertEqual(rotate.status_code, 403, (role_name, rotate.content))

        client = self._client_for(self.super_admin)
        rotate = client.post(
            "/api/v1/products/erp/rotate-api-key/", {"api_key": "another-secret-99"}, format="json"
        )
        self.assertEqual(rotate.status_code, 200, rotate.content)
        self.assertEqual(rotate.data["api_key_masked"], "••••t-99")
        self.product.refresh_from_db()
        self.assertEqual(self.product.get_api_key(), "another-secret-99")

    def test_sync_action_and_upstream_error_shape(self):
        client = self._client_for(self.admin)
        with patch("apps.products.services.get_adapter", return_value=FakeERPAdapter(self.product)):
            res = client.post("/api/v1/products/erp/sync/")
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.data["sync"]["tenants_upserted"], 1)

        class DownAdapter(FakeERPAdapter):
            def list_accounts(self, **filters):
                raise ProductUpstreamError("ERP unreachable (test).")

        with patch("apps.products.services.get_adapter", return_value=DownAdapter(self.product)):
            res = client.post("/api/v1/products/erp/sync/")
        self.assertEqual(res.status_code, 502)
        self.assertIn("unreachable", res.data["detail"])
        self.product.refresh_from_db()
        self.assertEqual(self.product.health_status, "unhealthy")

    def test_support_cannot_sync(self):
        client = self._client_for(self.support)
        res = client.post("/api/v1/products/erp/sync/")
        self.assertEqual(res.status_code, 403)


class ERPAdapterSerializationTests(TestCase):
    def test_request_serializes_date_objects_to_iso_strings(self):
        import json
        from datetime import date

        from apps.products.adapters.erp import ERPAdapter

        product = make_product()
        adapter = ERPAdapter(product)
        captured = {}

        class _Resp:
            status_code = 200

            def json(self):
                return {"ok": True}

        def fake_request(method, url, params=None, data=None, headers=None, timeout=None):
            captured.update(method=method, url=url, data=data, headers=headers)
            return _Resp()

        adapter.session.request = fake_request
        adapter.change_plan("101", plan_code="pro", renewal_date=date(2027, 3, 15))
        body = json.loads(captured["data"])
        self.assertEqual(body["renewal_date"], "2027-03-15")
        self.assertEqual(captured["headers"]["Content-Type"], "application/json")


class SpeakAdapterTests(TestCase):
    def setUp(self):
        self.product = Product.objects.create(
            name="Webryxon Speak — Test",
            slug="speak-test",
            base_url="http://127.0.0.1:8000/api/platform/v1",
            adapter_key="speak",
            environment=Product.Environment.TEST,
        )

    def test_speak_adapter_registered_and_syncs_learner_and_currency(self):
        from apps.products.adapters import get_adapter
        from apps.products.adapters.speak import SpeakAdapter

        self.assertIsInstance(get_adapter(self.product), SpeakAdapter)

        speak_payload = {
            "count": 1,
            "plans": [
                {
                    "id": 1,
                    "code": "starter-monthly-usd",
                    "name": "Starter Monthly (USD)",
                    "currency": "USD",
                    "monthly_price": "3.00",
                    "yearly_price": None,
                    "limits": {"daily_limit_seconds": 3600, "daily_limit_minutes": 60},
                    "is_active": True,
                    "features": {"ai_voice_coaching": True},
                }
            ],
            "accounts": [
                {
                    "id": 7,
                    "name": "Meera Learner",
                    "owner_name": "Meera Learner",
                    "owner_email": "meera@speak.test",
                    "country_code": "US",
                    "currency_code": "USD",
                    "industry_profile": "Malayalam",
                    "industry_profile_code": "malayalam",
                    "industry_subtype": "beginner",
                    "is_onboarded": True,
                    "is_active": True,
                    "usage": {"users_used": 1, "active_users": 1, "seconds_used_today": 120, "daily_limit_seconds": 3600},
                    "learner_profile": {
                        "full_name": "Meera Learner",
                        "email": "meera@speak.test",
                        "native_language": "malayalam",
                        "native_language_label": "Malayalam",
                        "preferred_language_level": "beginner",
                        "preferred_language_level_label": "Beginner (More Native Language)",
                        "country": "US",
                        "daily_goal_minutes": 45,
                        "onboarding_completed": True,
                    },
                    "subscription": {
                        "plan_code": "starter-monthly-usd",
                        "plan_name": "Starter Monthly (USD)",
                        "status": "active",
                        "renewal_date": "2027-02-01",
                    },
                }
            ],
        }

        class FakeSpeakAdapter:
            def list_accounts(self, **filters):
                return speak_payload

        with patch("apps.products.services.get_adapter", return_value=FakeSpeakAdapter()):
            counts = sync_product(self.product)

        self.assertEqual(counts["tenants_upserted"], 1)
        plan = Plan.objects.get(product=self.product, code="starter-monthly-usd")
        self.assertEqual(plan.currency, "USD")
        self.assertEqual(plan.monthly_price, Decimal("3.00"))

        tenant = Tenant.objects.get(product=self.product, external_id="7")
        self.assertEqual(tenant.owner_email, "meera@speak.test")
        from apps.subscriptions.serializers import TenantSerializer

        data = TenantSerializer(tenant).data
        self.assertEqual(data["product_adapter_key"], "speak")
        self.assertEqual(data["learner_profile"]["daily_goal_minutes"], 45)

    def test_seed_speak_product_command_is_idempotent(self):
        call_command("seed_speak_product", "--slug", "speak-test")
        self.assertTrue(Product.objects.filter(slug="speak-test", adapter_key="speak").exists())
