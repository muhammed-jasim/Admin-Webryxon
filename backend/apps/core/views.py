"""Health/wake endpoints (ported from ERP core views, minus ERP-specific uploads)."""
from django.db import connection
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.views import View


class PingView(View):
    """Lightweight unauthenticated wake-up endpoint without database access."""

    def get(self, request):
        response = JsonResponse({"status": "ok"})
        response["Cache-Control"] = "no-store"
        return response

    def head(self, request):
        response = HttpResponse(status=200, content_type="application/json")
        response["Cache-Control"] = "no-store"
        return response


class RootStatusView(View):
    """Friendly root response for the API service URL so `/` does not return 404."""

    def get(self, request):
        return JsonResponse(
            {
                "service": "Webryxon Admin API",
                "status": "ok",
                "health": "/api/health/",
                "docs": "/api/docs/",
            }
        )

    def head(self, request):
        return HttpResponse(status=200, content_type="application/json")


class HealthCheckView(View):
    """Unauthenticated health endpoint running SELECT 1 to check/wake PostgreSQL."""

    @staticmethod
    def _is_db_healthy():
        try:
            connection.ensure_connection()
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
            return True
        except Exception:
            return False

    def get(self, request):
        if self._is_db_healthy():
            now = timezone.now().isoformat().replace("+00:00", "Z")
            response = JsonResponse({"status": "ok", "time": now})
            response["Cache-Control"] = "no-store"
            return response

        response = JsonResponse({"status": "degraded", "database": "down"}, status=503)
        response["Cache-Control"] = "no-store"
        return response

    def head(self, request):
        status_code = 200 if self._is_db_healthy() else 503
        response = HttpResponse(status_code, content_type="application/json")
        response["Cache-Control"] = "no-store"
        return response


class DashboardStatsView(View):
    """GET /api/v1/dashboard/stats/?product=<slug> — aggregates over mirrors.

    Auth: DRF default JWT via dispatch override below (plain View base kept
    for health endpoints; this view enforces authentication manually).
    """

    def get(self, request):
        from django.db.models import Count
        from django.db.models.functions import Coalesce, TruncDate
        from rest_framework_simplejwt.authentication import JWTAuthentication
        from rest_framework.exceptions import AuthenticationFailed

        try:
            auth_result = JWTAuthentication().authenticate(request)
        except Exception as exc:
            return JsonResponse({"detail": str(getattr(exc, "detail", exc) or "Authentication required.")}, status=401)
        if not auth_result or not auth_result[0].is_active:
            return JsonResponse({"detail": "Authentication required."}, status=401)

        from apps.audit.models import AuditLog
        from apps.plans.models import Plan
        from apps.products.models import Product
        from apps.subscriptions.models import Subscription, Tenant

        product_slug = (request.GET.get("product") or "").strip()
        tenants = Tenant.objects.all()
        subs = Subscription.objects.select_related("tenant", "plan", "product")
        plans = Plan.objects.filter(is_active=True)
        products = Product.objects.all()
        if product_slug and product_slug != "all":
            tenants = tenants.filter(product__slug=product_slug)
            subs = subs.filter(product__slug=product_slug)
            plans = plans.filter(product__slug=product_slug)
            products = products.filter(slug=product_slug)

        now = timezone.now()
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        last_7d = now - timezone.timedelta(days=7)
        last_30d = now - timezone.timedelta(days=30)

        from django.db.models import Q

        def signup_qs(since):
            return tenants.filter(Q(external_created_at__gte=since) | Q(external_created_at__isnull=True, created_at__gte=since))

        # 30-day signup series (zero-filled)
        series_days = [ (today_start - timezone.timedelta(days=offset)).date() for offset in range(29, -1, -1) ]
        day_counts = {
            row["day"]: row["n"]
            for row in tenants.filter(
                Q(external_created_at__gte=last_30d) | Q(external_created_at__isnull=True, created_at__gte=last_30d)
            )
            .annotate(day=TruncDate(Coalesce("external_created_at", "created_at")))
            .values("day")
            .annotate(n=Count("id"))
        }
        signups_series = [
            {"date": day.isoformat(), "signups": int(day_counts.get(day, 0))} for day in series_days
        ]

        distribution = (
            subs.values("plan__code", "plan__name")
            .annotate(n=Count("id"))
            .order_by("-n")
        )
        plan_distribution = [
            {"plan_code": row["plan__code"] or "no_plan", "plan_name": row["plan__name"] or "No plan", "count": row["n"]}
            for row in distribution
        ]

        horizon_date = (now + timezone.timedelta(days=14)).date()
        expiring_qs = subs.filter(
            Q(renewal_date__isnull=False, renewal_date__lte=horizon_date, renewal_date__gte=now.date())
            | Q(trial_end__isnull=False, trial_end__lte=now + timezone.timedelta(days=14), trial_end__gte=now)
        ).order_by("renewal_date", "trial_end")[:10]
        plans_expiring_soon = [
            {
                "tenant_id": sub.tenant_id,
                "tenant_name": sub.tenant.name,
                "product_slug": sub.product.slug,
                "plan_code": sub.plan.code if sub.plan else "",
                "status": sub.status,
                "renewal_date": sub.renewal_date.isoformat() if sub.renewal_date else None,
                "trial_end": sub.trial_end.isoformat() if sub.trial_end else None,
            }
            for sub in expiring_qs
        ]

        from decimal import Decimal

        mrr = Decimal("0")
        for sub in subs.filter(status="active").select_related("plan"):
            if sub.plan is not None:
                equivalent = sub.plan.monthly_equivalent_price
                if equivalent is not None:
                    mrr += equivalent

        users_estimate = 0
        for usage in tenants.values_list("usage_summary", flat=True):
            if isinstance(usage, dict):
                users_estimate += int(usage.get("active_users") or 0)

        recent = AuditLog.objects.order_by("-created_at")[:10]
        recent_activity = [
            {
                "id": entry.pk,
                "action": entry.action,
                "actor_email": entry.actor_email,
                "target_type": entry.target_type,
                "target_id": entry.target_id,
                "product_slug": entry.product_slug,
                "before": entry.before or {},
                "after": entry.after or {},
                "created_at": entry.created_at.isoformat(),
            }
            for entry in recent
        ]

        products_data = [
            {
                "id": p.pk,
                "slug": p.slug,
                "name": p.name,
                "status": p.status,
                "health_status": p.health_status,
                "last_synced_at": p.last_synced_at.isoformat() if p.last_synced_at else None,
                "tenants_count": p.tenants.count(),
            }
            for p in products
        ]

        return JsonResponse(
            {
                "product": product_slug or "all",
                "total_tenants": tenants.count(),
                "active_tenants": tenants.filter(is_active=True).count(),
                "total_users_estimate": users_estimate,
                "active_subscriptions": subs.filter(status="active").count(),
                "trial_subscriptions": subs.filter(status="trial").count(),
                "suspended_subscriptions": subs.filter(status="suspended").count(),
                "new_signups": {
                    "today": signup_qs(today_start).count(),
                    "last_7d": signup_qs(last_7d).count(),
                    "last_30d": signup_qs(last_30d).count(),
                },
                "mrr": str(mrr),
                "revenue_this_month": "0",
                "payments_available": False,
                "plans_total": plans.count(),
                "plans_expiring_soon": plans_expiring_soon,
                "signups_series": signups_series,
                "plan_distribution": plan_distribution,
                "recent_activity": recent_activity,
                "products": products_data,
            }
        )
