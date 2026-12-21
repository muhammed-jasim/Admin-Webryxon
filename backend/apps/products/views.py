from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.accounts.permissions import IsAdminRole, IsSuperAdminRole
from apps.audit.services import log_action

from .adapters.base import ProductUpstreamError
from .models import Product
from .serializers import ApiKeyUpdateSerializer, ProductSerializer
from .services import health_check_product, sync_product


class ProductViewSet(viewsets.ModelViewSet):
    """Product registry. Reads: any admin role. Writes: Super Admin only.
    Sync/health actions: Admin+."""

    queryset = Product.objects.all()
    serializer_class = ProductSerializer
    lookup_field = "slug"
    filterset_fields = ["status", "adapter_key", "environment"]
    search_fields = ["name", "slug", "description"]
    ordering_fields = ["sort_order", "name", "created_at"]

    def get_permissions(self):
        if self.action in ("sync", "health_check"):
            return [IsAdminRole()]
        if self.action in ("list", "retrieve"):
            return [permissions.IsAuthenticated()]
        return [IsSuperAdminRole()]

    def perform_create(self, serializer):
        product = serializer.save()
        log_action(
            actor=self.request.user, action="product.create", target_type="product",
            target_id=str(product.pk), request=self.request, product_slug=product.slug,
            after={"name": product.name, "slug": product.slug, "adapter_key": product.adapter_key},
        )

    def perform_update(self, serializer):
        before = {
            "name": serializer.instance.name,
            "slug": serializer.instance.slug,
            "base_url": serializer.instance.base_url,
            "status": serializer.instance.status,
            "has_api_key": serializer.instance.has_api_key,
        }
        product = serializer.save()
        log_action(
            actor=self.request.user, action="product.update", target_type="product",
            target_id=str(product.pk), request=self.request, product_slug=product.slug,
            before=before,
            after={
                "name": product.name, "slug": product.slug, "base_url": product.base_url,
                "status": product.status, "has_api_key": product.has_api_key,
            },
        )

    @action(detail=True, methods=["post"], url_path="health-check")
    def health_check(self, request, slug=None):
        product = self.get_object()
        healthy, detail = health_check_product(product)
        log_action(
            actor=request.user, action="product.health_check", target_type="product",
            target_id=str(product.pk), request=request, product_slug=product.slug,
            after={"healthy": healthy, "detail": detail[:200]},
        )
        data = ProductSerializer(product).data
        data["healthy"] = healthy
        return Response(data)

    @action(detail=True, methods=["post"])
    def sync(self, request, slug=None):
        product = self.get_object()
        try:
            counts = sync_product(product, actor=request.user, request=request)
        except ProductUpstreamError as exc:
            return Response({"detail": exc.detail}, status=exc.status_code)
        data = ProductSerializer(product).data
        data["sync"] = counts
        return Response(data)

    @action(detail=True, methods=["post"], url_path="rotate-api-key")
    def rotate_api_key(self, request, slug=None):
        product = self.get_object()
        serializer = ApiKeyUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        product.set_api_key(serializer.validated_data["api_key"])
        product.health_status = product.HealthStatus.UNKNOWN
        product.health_detail = "API key updated — run a health check."
        product.save(update_fields=["api_key_enc", "health_status", "health_detail", "updated_at"])
        log_action(
            actor=request.user, action="product.api_key_updated", target_type="product",
            target_id=str(product.pk), request=request, product_slug=product.slug,
            after={"api_key_masked": product.api_key_masked},
        )
        return Response(ProductSerializer(product).data)
