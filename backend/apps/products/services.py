"""Sync service: mirrors a product's plans/tenants/subscriptions into Admin DB.

ERP is authoritative for tenant/subscription state. Writes from the panel go
through the adapter first, then the mirror row is refreshed from the ERP
response (`sync_single_account`), so mirror and ERP cannot silently diverge.
"""
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime

from apps.audit.services import log_action

from .adapters import get_adapter
from .adapters.base import ProductUpstreamError


def _parse_dt(value):
    if not value:
        return None
    if isinstance(value, str) and value.endswith("Z"):
        value = value[:-1] + "+00:00"
    parsed = parse_datetime(str(value))
    if parsed is None:
        parsed_date = parse_date(str(value))
        if parsed_date:
            return timezone.make_aware(timezone.datetime.combine(parsed_date, timezone.datetime.min.time()))
        return None
    if timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed, timezone.get_current_timezone())
    return parsed


def _parse_date(value):
    if not value:
        return None
    if isinstance(value, str) and "T" in value:
        dt = _parse_dt(value)
        return dt.date() if dt else None
    return parse_date(str(value))


def _pretty_label(feature_key):
    return " ".join(word.capitalize() for word in str(feature_key).split("_"))


def upsert_plan(product, pdata):
    """Upsert one ERP plan payload. Null ERP prices never overwrite Admin prices."""
    from apps.plans.models import Plan, PlanFeature

    code = (pdata.get("code") or "").strip()
    if not code:
        return None
    existing = Plan.objects.filter(product=product, code=code).first()
    defaults = {
        "external_id": str(pdata.get("id") or ""),
        "name": pdata.get("name") or code.title(),
        "tagline": pdata.get("tagline") or "",
        "description": pdata.get("description") or pdata.get("tagline") or "",
        "highlights": pdata.get("highlights") or [],
        "limits": pdata.get("limits") or {},
        "sort_order": pdata.get("sort_order") or 0,
        "is_active": True,
    }
    # Price preservation: only overwrite when ERP actually sends a price.
    if pdata.get("monthly_price") is not None:
        defaults["monthly_price"] = pdata["monthly_price"]
    if pdata.get("yearly_price") is not None:
        defaults["yearly_price"] = pdata["yearly_price"]
    if pdata.get("currency"):
        defaults["currency"] = str(pdata["currency"]).strip().upper()[:10]
    if pdata.get("is_active") is not None:
        defaults["is_active"] = bool(pdata["is_active"])
    if pdata.get("trial_days"):
        defaults["trial_days"] = int(pdata["trial_days"])

    if existing is None:
        plan = Plan.objects.create(product=product, code=code, **defaults)
    else:
        for field, value in defaults.items():
            setattr(existing, field, value)
        existing.save(update_fields=list(defaults.keys()) + ["updated_at"])
        plan = existing

    features = pdata.get("features") or {}
    if isinstance(features, dict):
        for idx, (feature_key, enabled) in enumerate(sorted(features.items())):
            row, created = PlanFeature.objects.get_or_create(
                plan=plan,
                feature_key=str(feature_key)[:60],
                defaults={
                    "is_enabled": bool(enabled),
                    "display_label": _pretty_label(feature_key),
                    "sort_order": idx * 10,
                },
            )
            if not created and row.is_enabled != bool(enabled):
                row.is_enabled = bool(enabled)
                row.save(update_fields=["is_enabled", "updated_at"])
    return plan


def upsert_account(product, acc):
    """Upsert one ERP platform account payload into Tenant + Subscription mirrors."""
    from apps.plans.models import Plan
    from apps.subscriptions.models import Subscription, Tenant

    external_id = str(acc.get("id") or "")
    if not external_id:
        return None
    sub_data = acc.get("subscription") or {}
    status = (sub_data.get("status") or "").strip()
    defaults = {
        "name": acc.get("name") or f"Tenant {external_id}",
        "owner_name": acc.get("owner_name") or "",
        "owner_email": acc.get("owner_email") or "",
        "owner_phone": acc.get("owner_phone") or "",
        "industry_profile": acc.get("industry_profile") or "",
        "industry_profile_code": acc.get("industry_profile_code") or "",
        "industry_subtype": acc.get("industry_subtype") or "",
        "is_onboarded": bool(acc.get("is_onboarded")),
        "is_active": status != Subscription.Status.SUSPENDED,
        "usage_summary": acc.get("usage") or {},
        "external_created_at": _parse_dt(acc.get("created_at")),
        "raw": acc,
    }
    # God-mode company fields (present on newer ERP payloads; never wipe on old ones).
    for field in ("phone", "address", "tax_number", "state", "country_code", "currency_code"):
        if field in acc:
            defaults[field] = acc.get(field) or ""
    tenant, _created = Tenant.objects.update_or_create(
        product=product,
        external_id=external_id,
        defaults=defaults,
    )

    plan_code = (sub_data.get("effective_plan_code") or sub_data.get("plan_code") or "").strip()
    plan = None
    if plan_code:
        plan = Plan.objects.filter(product=product, code=plan_code).first()
        if plan is None:
            plan = Plan.objects.create(
                product=product,
                code=plan_code,
                name=sub_data.get("effective_plan_name") or sub_data.get("plan_name") or plan_code.title(),
                limits=sub_data.get("limits") or {},
            )
    sub_defaults = {
        "product": product,
        "plan": plan,
        "status": (status or Subscription.Status.TRIAL)[:20],
        "trial_start": _parse_dt(sub_data.get("trial_start")),
        "trial_end": _parse_dt(sub_data.get("trial_end")),
        "plan_start": _parse_dt(sub_data.get("plan_start")),
        "renewal_date": _parse_date(sub_data.get("renewal_date")),
        "raw": {**sub_data, "plan_prices": acc.get("plan_prices") or {}},
    }
    if "extra_users" in sub_data and sub_data.get("extra_users") is not None:
        try:
            sub_defaults["extra_users"] = max(0, int(sub_data.get("extra_users") or 0))
        except (TypeError, ValueError):
            pass
    Subscription.objects.update_or_create(
        tenant=tenant,
        defaults=sub_defaults,
    )
    # Full-detail payloads carry every ERP user of the company.
    users = acc.get("users")
    if isinstance(users, list) and users:
        upsert_account_users(product, tenant, users)
    return tenant


def upsert_account_users(product, tenant, users):
    """Upsert ERP user payloads into TenantUser mirrors. Returns count upserted."""
    from apps.subscriptions.models import TenantUser

    count = 0
    for udata in users or []:
        external_user_id = str(udata.get("id") or "")
        if not external_user_id:
            continue
        TenantUser.objects.update_or_create(
            tenant=tenant,
            external_user_id=external_user_id,
            defaults={
                "product": product,
                "email": udata.get("email") or "",
                "full_name": udata.get("full_name") or "",
                "phone": udata.get("phone") or "",
                "role": udata.get("role") or "",
                "is_account_owner": bool(udata.get("is_account_owner")),
                "is_active": bool(udata.get("is_active", True)),
                "custom_role_name": udata.get("custom_role_name") or "",
                "external_last_login_at": _parse_dt(udata.get("last_login_at")),
                "external_created_at": _parse_dt(udata.get("created_at")),
                "raw": udata,
            },
        )
        count += 1
    return count


def sync_account_users(product, tenant):
    """Fetch one tenant's ERP users live and mirror them. Raises ProductUpstreamError."""
    adapter = get_adapter(product)
    payload = adapter.list_account_users(tenant.external_id)
    users = payload.get("results") or payload.get("users") or []
    return upsert_account_users(product, tenant, users)


def sync_single_account(product, account_payload):
    """Refresh one mirror row from an ERP write-through response payload."""
    return upsert_account(product, account_payload or {})


def health_check_product(product):
    adapter = get_adapter(product)
    healthy, detail = adapter.health_check()
    product.mark_health(healthy, detail)
    return healthy, detail


def sync_product(product, actor=None, request=None):
    """Full mirror sync for one product. Returns counts dict. Raises ProductUpstreamError."""
    adapter = get_adapter(product)
    try:
        payload = adapter.list_accounts()
    except ProductUpstreamError as exc:
        product.mark_health(False, exc.detail)
        raise
    accounts = payload.get("accounts") or payload.get("results") or []
    plans_data = payload.get("plans") or []

    plans_count = 0
    for pdata in plans_data:
        if upsert_plan(product, pdata):
            plans_count += 1
    tenants_count = 0
    for acc in accounts:
        if upsert_account(product, acc):
            tenants_count += 1

    now = timezone.now()
    product.last_synced_at = now
    product.health_status = product.HealthStatus.HEALTHY
    product.health_detail = f"Sync completed {now.isoformat()}: {tenants_count} tenant(s), {plans_count} plan(s)."
    product.last_health_check_at = now
    product.save(update_fields=["last_synced_at", "health_status", "health_detail", "last_health_check_at", "updated_at"])

    counts = {
        "plans_upserted": plans_count,
        "tenants_upserted": tenants_count,
        "subscriptions_upserted": tenants_count,
        "accounts_seen": len(accounts),
    }
    log_action(
        actor=actor,
        action="product.sync",
        target_type="product",
        target_id=str(product.pk),
        request=request,
        product_slug=product.slug,
        after={**counts, "product": product.slug},
    )
    return counts
