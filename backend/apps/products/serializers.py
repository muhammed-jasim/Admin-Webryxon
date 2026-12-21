from rest_framework import serializers

from .models import Product


class ProductSerializer(serializers.ModelSerializer):
    """api_key is write-only; reads expose only a masked hint + presence flag."""

    api_key = serializers.CharField(write_only=True, required=False, allow_blank=True, trim_whitespace=True)
    api_key_masked = serializers.CharField(read_only=True)
    has_api_key = serializers.SerializerMethodField()
    tenants_count = serializers.SerializerMethodField()
    active_subscriptions_count = serializers.SerializerMethodField()
    plans_count = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            "id",
            "name",
            "slug",
            "description",
            "environment",
            "status",
            "adapter_key",
            "base_url",
            "api_key",
            "api_key_masked",
            "has_api_key",
            "feature_flags",
            "health_status",
            "health_detail",
            "last_health_check_at",
            "last_synced_at",
            "sort_order",
            "tenants_count",
            "active_subscriptions_count",
            "plans_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "health_status",
            "health_detail",
            "last_health_check_at",
            "last_synced_at",
            "created_at",
            "updated_at",
        ]

    def get_has_api_key(self, obj):
        return obj.has_api_key

    def get_tenants_count(self, obj):
        return obj.tenants.count()

    def get_active_subscriptions_count(self, obj):
        return obj.subscriptions.filter(status="active").count()

    def get_plans_count(self, obj):
        return obj.plans.filter(is_active=True).count()

    def update(self, instance, validated_data):
        api_key = validated_data.pop("api_key", None)
        super().update(instance, validated_data)
        if api_key:
            instance.set_api_key(api_key)
            instance.save(update_fields=["api_key_enc", "updated_at"])
        return instance

    def create(self, validated_data):
        api_key = validated_data.pop("api_key", None)
        product = super().create(validated_data)
        if api_key:
            product.set_api_key(api_key)
            product.save(update_fields=["api_key_enc", "updated_at"])
        return product


class ApiKeyUpdateSerializer(serializers.Serializer):
    api_key = serializers.CharField(min_length=8, trim_whitespace=True)
