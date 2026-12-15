from rest_framework import serializers

from .models import Subscription, Tenant


class PlanSummarySerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    code = serializers.CharField(read_only=True)
    name = serializers.CharField(read_only=True)
    monthly_price = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True, allow_null=True)
    yearly_price = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True, allow_null=True)
    currency = serializers.CharField(read_only=True)


class SubscriptionSerializer(serializers.ModelSerializer):
    plan = serializers.SerializerMethodField()
    plan_code = serializers.CharField(source="plan.code", read_only=True, default=None)
    tenant_id = serializers.IntegerField(source="tenant.pk", read_only=True)
    tenant_name = serializers.CharField(source="tenant.name", read_only=True)

    class Meta:
        model = Subscription
        fields = [
            "id",
            "tenant_id",
            "tenant_name",
            "plan",
            "plan_code",
            "status",
            "trial_start",
            "trial_end",
            "plan_start",
            "renewal_date",
            "cancelled_at",
            "notes",
            "created_at",
            "updated_at",
        ]

    def get_plan(self, obj):
        if obj.plan is None:
            return None
        return PlanSummarySerializer(obj.plan).data


class TenantSerializer(serializers.ModelSerializer):
    product_slug = serializers.CharField(source="product.slug", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    subscription = SubscriptionSerializer(read_only=True)

    class Meta:
        model = Tenant
        fields = [
            "id",
            "product",
            "product_slug",
            "product_name",
            "external_id",
            "name",
            "owner_name",
            "owner_email",
            "owner_phone",
            "industry_profile",
            "industry_profile_code",
            "industry_subtype",
            "is_onboarded",
            "is_active",
            "usage_summary",
            "external_created_at",
            "subscription",
            "created_at",
            "updated_at",
        ]
