import django_filters
from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.accounts.permissions import IsAdminRole, SupportReadOnlyMutationDenied
from apps.audit.services import log_action
from apps.products.adapters import get_adapter
from apps.products.adapters.base import ProductUpstreamError
from apps.products.services import upsert_plan

from .models import Plan
from .serializers import PlanSerializer


class PlanFilter(django_filters.FilterSet):
    product = django_filters.CharFilter(method="filter_product")
    status = django_filters.CharFilter(method="filter_status")

    class Meta:
        model = Plan
        fields = ["product", "status", "is_active", "code"]

    def filter_product(self, queryset, name, value):
        return queryset.filter(product__slug=value)

    def filter_status(self, queryset, name, value):
        lookup = {"active": True, "inactive": False, "archived": False}
        if value in lookup:
            return queryset.filter(is_active=lookup[value])
        return queryset


class PlanViewSet(viewsets.ModelViewSet):
    """Plans per product. Support: read-only. Admin+: CRUD (mirror; ERP sync merges)."""

    queryset = Plan.objects.select_related("product").prefetch_related("feature_rows")
    serializer_class = PlanSerializer
    filterset_class = PlanFilter
    search_fields = ["name", "code", "description"]
    ordering_fields = ["sort_order", "name", "monthly_price", "created_at"]

    def get_permissions(self):
        if self.action in ("list", "retrieve", "tenants"):
            return [permissions.IsAuthenticated()]
        return [SupportReadOnlyMutationDenied(), IsAdminRole()]

    def perform_create(self, serializer):
        plan = serializer.save()
        log_action(
            actor=self.request.user, action="plan.create", target_type="plan",
            target_id=str(plan.pk), request=self.request, product_slug=plan.product.slug,
            after={"code": plan.code, "name": plan.name},
        )

    def perform_update(self, serializer):
        plan = serializer.instance
        before = {"name": plan.name, "monthly_price": str(plan.monthly_price or ""), "is_active": plan.is_active}
        plan = serializer.save()
        log_action(
            actor=self.request.user, action="plan.update", target_type="plan",
            target_id=str(plan.pk), request=self.request, product_slug=plan.product.slug,
            before=before,
            after={"name": plan.name, "monthly_price": str(plan.monthly_price or ""), "is_active": plan.is_active},
        )

    @action(detail=True, methods=["post"], url_path="push-to-product")
    def push_to_product(self, request, pk=None):
        """Push this plan's edited definition back to the product (ERP write-back)."""
        plan = self.get_object()
        if not plan.external_id:
            return Response(
                {"detail": "This plan has no product id yet — sync the product first, then push."},
                status=400,
            )
        before = {
            "name": plan.name,
            "monthly_price": str(plan.monthly_price) if plan.monthly_price is not None else None,
            "yearly_price": str(plan.yearly_price) if plan.yearly_price is not None else None,
            "is_active": plan.is_active,
        }
        payload = {
            "name": plan.name,
            "tagline": plan.tagline,
            "monthly_price": str(plan.monthly_price) if plan.monthly_price is not None else None,
            "yearly_price": str(plan.yearly_price) if plan.yearly_price is not None else None,
            "limits": plan.limits or {},
            "highlights": plan.highlights or [],
            "sort_order": plan.sort_order,
            "is_active": plan.is_active,
        }
        adapter = get_adapter(plan.product)
        try:
            plan_payload = adapter.update_plan(plan.external_id, **payload)
        except ProductUpstreamError as exc:
            return Response({"detail": exc.detail}, status=exc.status_code)
        refreshed = upsert_plan(plan.product, plan_payload) or plan
        refreshed.refresh_from_db()
        log_action(
            actor=request.user, action="plan.push_to_product", target_type="plan",
            target_id=str(plan.pk), request=request, product_slug=plan.product.slug,
            before=before,
            after={
                "name": refreshed.name,
                "monthly_price": str(refreshed.monthly_price) if refreshed.monthly_price is not None else None,
                "yearly_price": str(refreshed.yearly_price) if refreshed.yearly_price is not None else None,
                "is_active": refreshed.is_active,
            },
        )
        return Response(PlanSerializer(refreshed).data)

    @action(detail=True, methods=["get"])
    def tenants(self, request, pk=None):
        from apps.subscriptions.serializers import TenantSerializer

        plan = self.get_object()
        tenants = plan.subscriptions.select_related("tenant", "tenant__product").values_list(
            "tenant_id", flat=True
        )
        from apps.subscriptions.models import Tenant

        qs = Tenant.objects.filter(pk__in=list(tenants)).select_related("product", "subscription__plan")
        page = self.paginate_queryset(qs)
        if page is not None:
            return self.get_paginated_response(TenantSerializer(page, many=True).data)
        return Response(TenantSerializer(qs, many=True).data)
