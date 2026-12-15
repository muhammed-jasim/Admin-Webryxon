"""Tenant ("Users") and Subscription endpoints over the ERP mirrors.

Lifecycle actions write through to the product adapter FIRST, then refresh
the mirror from the ERP response payload — never mirror-only writes.
"""
import csv
import io
from datetime import timedelta

import django_filters
from django.db.models import Q
from django.http import StreamingHttpResponse
from django.utils import timezone
from rest_framework import permissions, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsAdminRole
from apps.audit.models import AuditLog
from apps.audit.services import log_action
from apps.products.adapters import get_adapter
from apps.products.adapters.base import ProductUpstreamError
from apps.products.services import sync_single_account

from .models import Subscription, Tenant
from .serializers import SubscriptionSerializer, TenantSerializer

LIFECYCLE_ACTIONS = {"suspend", "reactivate", "change-plan", "extend-trial", "set-renewal"}


class TenantFilter(django_filters.FilterSet):
    product = django_filters.CharFilter(method="filter_product")
    status = django_filters.CharFilter(method="filter_status")
    plan = django_filters.CharFilter(method="filter_plan")

    class Meta:
        model = Tenant
        fields = ["product", "status", "plan", "is_onboarded", "is_active"]

    def filter_product(self, queryset, name, value):
        return queryset.filter(product__slug=value)

    def filter_status(self, queryset, name, value):
        return queryset.filter(subscription__status=value)

    def filter_plan(self, queryset, name, value):
        return queryset.filter(subscription__plan__code=value)


def _tenant_snapshot(tenant):
    sub = getattr(tenant, "subscription", None)
    return {
        "name": tenant.name,
        "status": getattr(sub, "status", "") if sub else "",
        "plan_code": sub.plan.code if (sub and sub.plan) else "",
    }


class TenantViewSet(viewsets.ReadOnlyModelViewSet):
    """ERP tenants mirror: list/detail/CSV read; lifecycle actions write-through."""

    queryset = Tenant.objects.select_related("product", "subscription__plan")
    serializer_class = TenantSerializer
    # ReadOnlyModelViewSet defaults to GET-only; lifecycle actions need POST.
    http_method_names = ["get", "post", "head", "options"]
    filterset_class = TenantFilter
    search_fields = ["name", "owner_name", "owner_email", "owner_phone", "external_id"]
    ordering_fields = ["external_created_at", "name", "created_at"]
    ordering = ["-external_created_at"]

    def get_permissions(self):
        if self.action in ("list", "retrieve", "export"):
            return [permissions.IsAuthenticated()]
        return [IsAdminRole()]

    # -- detail enrichment --------------------------------------------------- #
    def retrieve(self, request, *args, **kwargs):
        response = super().retrieve(request, *args, **kwargs)
        tenant = self.get_object()
        entries = (
            AuditLog.objects.filter(target_type="tenant", target_id=str(tenant.pk)).order_by("-created_at")[:20]
        )
        response.data["recent_activity"] = [
            {
                "id": entry.pk,
                "action": entry.action,
                "actor_email": entry.actor_email,
                "before": entry.before,
                "after": entry.after,
                "created_at": entry.created_at.isoformat(),
            }
            for entry in entries
        ]
        return response

    # -- write-through helper ------------------------------------------------ #
    def _write_through(self, request, tenant, audit_action, adapter_call, payload=None):
        before = _tenant_snapshot(tenant)
        adapter = get_adapter(tenant.product)
        try:
            account_payload = adapter_call(adapter, payload or {})
        except ProductUpstreamError as exc:
            return Response({"detail": exc.detail}, status=exc.status_code)
        refreshed = sync_single_account(tenant.product, account_payload) or tenant
        refreshed.refresh_from_db()
        log_action(
            actor=request.user,
            action=f"tenant.{audit_action}",
            target_type="tenant",
            target_id=str(tenant.pk),
            request=request,
            product_slug=tenant.product.slug,
            before=before,
            after=_tenant_snapshot(refreshed),
        )
        return Response(TenantSerializer(refreshed).data)

    def _adapter_call(self, tenant, name, payload):
        adapter = get_adapter(tenant.product)
        method = getattr(adapter, name)
        return method(tenant.external_id, **payload)

    # -- lifecycle actions --------------------------------------------------- #
    @action(detail=True, methods=["post"], url_path="suspend")
    def suspend(self, request, pk=None):
        tenant = self.get_object()
        return self._write_through(
            request, tenant, "suspend",
            lambda adapter, p: self._adapter_call(tenant, "suspend_account", p),
            {"notes": str(request.data.get("notes") or "")},
        )

    @action(detail=True, methods=["post"], url_path="reactivate")
    def reactivate(self, request, pk=None):
        tenant = self.get_object()
        payload = {}
        if request.data.get("plan_code"):
            payload["plan_code"] = request.data["plan_code"]
        if request.data.get("renewal_date"):
            payload["renewal_date"] = request.data["renewal_date"]
        if request.data.get("notes"):
            payload["notes"] = request.data["notes"]
        return self._write_through(
            request, tenant, "reactivate",
            lambda adapter, p: self._adapter_call(tenant, "reactivate_account", p), payload,
        )

    @action(detail=True, methods=["post"], url_path="change-plan")
    def change_plan(self, request, pk=None):
        tenant = self.get_object()
        serializer = ChangePlanSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return self._write_through(
            request, tenant, "change_plan",
            lambda adapter, p: self._adapter_call(tenant, "change_plan", p),
            serializer.validated_data,
        )

    @action(detail=True, methods=["post"], url_path="extend-trial")
    def extend_trial(self, request, pk=None):
        tenant = self.get_object()
        payload = {}
        if request.data.get("days") is not None:
            try:
                payload["days"] = int(request.data["days"])
            except (TypeError, ValueError):
                return Response({"detail": "days must be an integer."}, status=400)
        elif request.data.get("trial_end"):
            payload["trial_end"] = str(request.data["trial_end"])
        else:
            return Response({"detail": "Provide 'days' or 'trial_end'."}, status=400)
        if request.data.get("notes"):
            payload["notes"] = str(request.data["notes"])
        return self._write_through(
            request, tenant, "extend_trial",
            lambda adapter, p: self._adapter_call(tenant, "extend_trial", p), payload,
        )

    @action(detail=True, methods=["post"], url_path="set-renewal")
    def set_renewal(self, request, pk=None):
        tenant = self.get_object()
        serializer = SetRenewalSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = {"renewal_date": serializer.validated_data.get("renewal_date") or ""}
        if serializer.validated_data.get("notes"):
            payload["notes"] = serializer.validated_data["notes"]
        return self._write_through(
            request, tenant, "set_renewal",
            lambda adapter, p: self._adapter_call(tenant, "set_renewal", p), payload,
        )

    @action(detail=False, methods=["post"], url_path="bulk")
    def bulk(self, request):
        serializer = BulkActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        action_name = serializer.validated_data["action"]
        ids = serializer.validated_data["ids"]
        params = serializer.validated_data.get("params") or {}
        tenants = Tenant.objects.filter(pk__in=ids).select_related("product", "subscription__plan")
        found = {t.pk: t for t in tenants}
        method_map = {
            "suspend": "suspend_account",
            "reactivate": "reactivate_account",
            "change-plan": "change_plan",
            "extend-trial": "extend_trial",
            "set-renewal": "set_renewal",
        }
        results = []
        for tenant_id in ids:
            tenant = found.get(tenant_id)
            if tenant is None:
                results.append({"id": tenant_id, "ok": False, "detail": "Tenant not found."})
                continue
            before = _tenant_snapshot(tenant)
            try:
                adapter = get_adapter(tenant.product)
                getattr(adapter, method_map[action_name])(tenant.external_id, **params)
                ok, detail = True, ""
            except ProductUpstreamError as exc:
                ok, detail = False, exc.detail
            except Exception as exc:  # pragma: no cover - defensive
                ok, detail = False, str(exc)
            if ok:
                log_action(
                    actor=request.user, action=f"tenant.{action_name}_bulk", target_type="tenant",
                    target_id=str(tenant.pk), request=request, product_slug=tenant.product.slug,
                    before=before, after={"bulk_action": action_name, "params": params},
                )
            results.append({"id": tenant_id, "ok": ok, "detail": detail})
        log_action(
            actor=request.user, action="tenant.bulk_action", target_type="tenant",
            target_id="", request=request,
            after={"action": action_name, "ids": ids, "succeeded": sum(1 for r in results if r["ok"])},
        )
        return Response({"results": results})

    @action(detail=False, methods=["get"], url_path="export")
    def export(self, request):
        queryset = self.filter_queryset(self.get_queryset())
        log_action(
            actor=request.user, action="tenant.export_csv", target_type="tenant",
            target_id="", request=request,
            after={"count": queryset.count(), "filters": dict(request.query_params)},
        )

        def rows():
            buffer = io.StringIO()
            writer = csv.writer(buffer)
            yield buffer.getvalue()
            buffer.seek(0)
            buffer.truncate(0)
            writer.writerow([
                "id", "product", "external_id", "name", "owner_name", "owner_email", "owner_phone",
                "industry", "onboarded", "status", "plan_code", "plan_name", "trial_end", "renewal_date",
                "users_used", "products_used", "created_at",
            ])
            yield buffer.getvalue()
            buffer.seek(0)
            buffer.truncate(0)
            for tenant in queryset.iterator():
                sub = getattr(tenant, "subscription", None)
                usage = tenant.usage_summary or {}
                writer.writerow([
                    tenant.pk,
                    tenant.product.slug,
                    tenant.external_id,
                    tenant.name,
                    tenant.owner_name,
                    tenant.owner_email,
                    tenant.owner_phone,
                    tenant.industry_profile,
                    tenant.is_onboarded,
                    getattr(sub, "status", "") if sub else "",
                    sub.plan.code if (sub and sub.plan) else "",
                    sub.plan.name if (sub and sub.plan) else "",
                    sub.trial_end.isoformat() if sub and sub.trial_end else "",
                    sub.renewal_date.isoformat() if sub and sub.renewal_date else "",
                    usage.get("users_used", ""),
                    usage.get("products_used", ""),
                    tenant.external_created_at.isoformat() if tenant.external_created_at else "",
                ])
                yield buffer.getvalue()
                buffer.seek(0)
                buffer.truncate(0)

        response = StreamingHttpResponse(rows(), content_type="text/csv")
        response["Content-Disposition"] = 'attachment; filename="webryxon-tenants.csv"'
        return response


class ChangePlanSerializer(serializers.Serializer):
    plan_code = serializers.SlugField()
    status = serializers.ChoiceField(choices=Subscription.Status.choices, required=False, default="active")
    plan_start = serializers.DateTimeField(required=False, allow_null=True)
    renewal_date = serializers.DateField(required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True, default="")


class SetRenewalSerializer(serializers.Serializer):
    renewal_date = serializers.DateField(required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True, default="")


class BulkActionSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.IntegerField(), allow_empty=False)
    action = serializers.ChoiceField(choices=sorted(LIFECYCLE_ACTIONS))
    params = serializers.DictField(required=False, default=dict)


class SubscriptionFilter(django_filters.FilterSet):
    product = django_filters.CharFilter(method="filter_product")
    plan = django_filters.CharFilter(method="filter_plan")

    class Meta:
        model = Subscription
        fields = ["product", "plan", "status"]

    def filter_product(self, queryset, name, value):
        return queryset.filter(product__slug=value)

    def filter_plan(self, queryset, name, value):
        return queryset.filter(plan__code=value)


class SubscriptionViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Subscription.objects.select_related("product", "tenant", "plan")
    serializer_class = SubscriptionSerializer
    filterset_class = SubscriptionFilter
    search_fields = ["tenant__name", "tenant__owner_email", "plan__code"]
    ordering_fields = ["renewal_date", "trial_end", "created_at"]

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.request.query_params.get("expiring_soon") in ("1", "true"):
            horizon = timezone.now().date() + timedelta(days=14)
            queryset = queryset.filter(
                Q(renewal_date__isnull=False, renewal_date__lte=horizon)
                | Q(trial_end__isnull=False, trial_end__lte=timezone.now() + timedelta(days=14))
            )
        return queryset
