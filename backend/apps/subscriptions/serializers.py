from rest_framework import serializers

from .models import Subscription, Tenant, TenantUser, subscription_expiry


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
    product_slug = serializers.CharField(source="product.slug", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    expiry_status = serializers.SerializerMethodField()
    days_to_expiry = serializers.SerializerMethodField()
    expiry_date = serializers.SerializerMethodField()

    class Meta:
        model = Subscription
        fields = [
            "id",
            "product_slug",
            "product_name",
            "tenant_id",
            "tenant_name",
            "plan",
            "plan_code",
            "status",
            "trial_start",
            "trial_end",
            "plan_start",
            "renewal_date",
            "extra_users",
            "expiry_date",
            "expiry_status",
            "days_to_expiry",
            "cancelled_at",
            "notes",
            "created_at",
            "updated_at",
        ]

    def get_expiry_status(self, obj):
        return subscription_expiry(obj)[0]

    def get_days_to_expiry(self, obj):
        return subscription_expiry(obj)[1]

    def get_expiry_date(self, obj):
        expiry_date = subscription_expiry(obj)[2]
        return expiry_date.isoformat() if expiry_date else None

    def get_plan(self, obj):
        if obj.plan is None:
            return None
        return PlanSummarySerializer(obj.plan).data


class TenantUserSerializer(serializers.ModelSerializer):
    tenant_id = serializers.IntegerField(source="tenant.pk", read_only=True)
    product_slug = serializers.CharField(source="product.slug", read_only=True)

    class Meta:
        model = TenantUser
        fields = [
            "id",
            "tenant_id",
            "product_slug",
            "external_user_id",
            "email",
            "full_name",
            "phone",
            "role",
            "is_account_owner",
            "is_active",
            "custom_role_name",
            "external_last_login_at",
            "external_created_at",
            "created_at",
            "updated_at",
        ]


class TenantSerializer(serializers.ModelSerializer):
    product_slug = serializers.CharField(source="product.slug", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_adapter_key = serializers.CharField(source="product.adapter_key", read_only=True)
    subscription = SubscriptionSerializer(read_only=True)
    users_count = serializers.SerializerMethodField()
    learner_profile = serializers.SerializerMethodField()

    class Meta:
        model = Tenant
        fields = [
            "id",
            "product",
            "product_slug",
            "product_name",
            "product_adapter_key",
            "external_id",
            "name",
            "owner_name",
            "owner_email",
            "owner_phone",
            "phone",
            "address",
            "tax_number",
            "state",
            "country_code",
            "currency_code",
            "industry_profile",
            "industry_profile_code",
            "industry_subtype",
            "is_onboarded",
            "is_active",
            "usage_summary",
            "learner_profile",
            "users_count",
            "external_created_at",
            "subscription",
            "created_at",
            "updated_at",
        ]

    def get_users_count(self, obj):
        return obj.users.count()

    def get_learner_profile(self, obj):
        raw = obj.raw if isinstance(obj.raw, dict) else {}
        profile = raw.get("learner_profile")
        return profile if isinstance(profile, dict) else None
