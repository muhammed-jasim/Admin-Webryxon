from rest_framework import serializers

from .models import Plan, PlanFeature


class PlanFeatureSerializer(serializers.ModelSerializer):
    class Meta:
        model = PlanFeature
        fields = [
            "id",
            "feature_key",
            "is_enabled",
            "category",
            "display_label",
            "value_label",
            "tooltip",
            "sort_order",
        ]


class PlanSerializer(serializers.ModelSerializer):
    feature_rows = PlanFeatureSerializer(many=True, required=False)
    status = serializers.SerializerMethodField()
    tenants_count = serializers.SerializerMethodField()
    active_subscriptions_count = serializers.SerializerMethodField()
    product_slug = serializers.CharField(source="product.slug", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)

    class Meta:
        model = Plan
        fields = [
            "id",
            "product",
            "product_slug",
            "product_name",
            "external_id",
            "code",
            "name",
            "description",
            "tagline",
            "monthly_price",
            "yearly_price",
            "currency",
            "default_billing_cycle",
            "trial_days",
            "limits",
            "highlights",
            "sort_order",
            "is_active",
            "status",
            "feature_rows",
            "tenants_count",
            "active_subscriptions_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["external_id", "created_at", "updated_at"]

    def get_status(self, obj):
        return "active" if obj.is_active else "inactive"

    def get_tenants_count(self, obj):
        return obj.subscriptions.count()

    def get_active_subscriptions_count(self, obj):
        return obj.subscriptions.filter(status="active").count()

    def _save_feature_rows(self, plan, rows):
        for row_data in rows or []:
            row, _created = PlanFeature.objects.update_or_create(
                plan=plan,
                feature_key=row_data["feature_key"],
                defaults={k: v for k, v in row_data.items() if k != "feature_key"},
            )
            row.refresh_from_db()

    def create(self, validated_data):
        rows = validated_data.pop("feature_rows", [])
        plan = super().create(validated_data)
        self._save_feature_rows(plan, rows)
        return plan

    def update(self, instance, validated_data):
        rows = validated_data.pop("feature_rows", None)
        plan = super().update(instance, validated_data)
        if rows is not None:
            self._save_feature_rows(plan, rows)
        return plan
