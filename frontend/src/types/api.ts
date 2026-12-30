export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export type ProductEnvironment = 'production' | 'test' | 'staging' | 'development';

export interface Product {
  id: number;
  name: string;
  slug: string;
  description: string;
  environment: ProductEnvironment;
  status: 'active' | 'inactive' | 'maintenance';
  adapter_key: string;
  base_url: string;
  api_key_masked: string;
  has_api_key: boolean;
  feature_flags: Record<string, boolean>;
  health_status: 'unknown' | 'healthy' | 'unhealthy';
  health_detail: string;
  last_health_check_at: string | null;
  last_synced_at: string | null;
  sort_order: number;
  tenants_count: number;
  active_subscriptions_count: number;
  plans_count: number;
  created_at: string;
  updated_at: string;
}

export interface PlanFeature {
  id: number;
  feature_key: string;
  is_enabled: boolean;
  category: string;
  display_label: string;
  value_label: string;
  tooltip: string;
  sort_order: number;
}

export interface Plan {
  id: number;
  product: number;
  product_slug: string;
  product_name: string;
  external_id: string;
  code: string;
  name: string;
  description: string;
  tagline: string;
  monthly_price: string | null;
  yearly_price: string | null;
  currency: string;
  default_billing_cycle: string;
  trial_days: number;
  limits: Record<string, number | null>;
  highlights: string[];
  sort_order: number;
  is_active: boolean;
  status: string;
  feature_rows: PlanFeature[];
  tenants_count: number;
  active_subscriptions_count: number;
  created_at: string;
  updated_at: string;
}

export interface PlanSummary {
  id: number;
  code: string;
  name: string;
  monthly_price: string | null;
  yearly_price: string | null;
  currency: string;
}

export interface Subscription {
  id: number;
  product_slug: string;
  product_name: string;
  tenant_id: number;
  tenant_name: string;
  plan: PlanSummary | null;
  plan_code: string | null;
  status: string;
  trial_start: string | null;
  trial_end: string | null;
  plan_start: string | null;
  renewal_date: string | null;
  extra_users: number;
  expiry_date: string | null;
  expiry_status: 'active' | 'expiring' | 'expired';
  days_to_expiry: number | null;
  cancelled_at: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface LearnerProfile {
  full_name: string;
  email: string;
  native_language: string;
  native_language_label?: string;
  preferred_language_level: string;
  preferred_language_level_label?: string;
  country: string;
  daily_goal_minutes: number;
  onboarding_completed: boolean;
  has_password?: boolean;
  is_active?: boolean;
  last_login_at?: string | null;
  date_joined?: string | null;
}

export interface SpeakRecentSession {
  id: number;
  topic: string;
  topic_label: string;
  started_at: string | null;
  duration_seconds: number;
}

export interface Tenant {
  id: number;
  product: number;
  product_slug: string;
  product_name: string;
  product_adapter_key?: string;
  external_id: string;
  name: string;
  owner_name: string;
  owner_email: string;
  owner_phone: string;
  phone: string;
  address: string;
  tax_number: string;
  state: string;
  country_code: string;
  currency_code: string;
  industry_profile: string;
  industry_profile_code: string;
  industry_subtype: string;
  is_onboarded: boolean;
  is_active: boolean;
  usage_summary: {
    users_used?: number;
    active_users?: number;
    pending_invites?: number;
    products_used?: number;
    seconds_used_today?: number;
    daily_limit_seconds?: number;
    total_sessions?: number;
    total_seconds_practiced?: number;
    [key: string]: unknown;
  };
  learner_profile?: LearnerProfile | null;
  users_count: number;
  external_created_at: string | null;
  subscription: Subscription | null;
  created_at: string;
  updated_at: string;
}

export interface TenantUser {
  id: number;
  tenant_id: number;
  product_slug: string;
  external_user_id: string;
  email: string;
  full_name: string;
  phone: string;
  role: string;
  is_account_owner: boolean;
  is_active: boolean;
  custom_role_name: string;
  external_last_login_at: string | null;
  external_created_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TenantDetail extends Tenant {
  plan_detail?: Plan | null;
  company_users?: TenantUser[];
  recent_sessions?: SpeakRecentSession[];
  recent_activity?: Array<{
    id: number;
    action: string;
    actor_email: string;
    before: Record<string, unknown>;
    after: Record<string, unknown>;
    created_at: string;
  }>;
}

export interface DashboardStats {
  product: string;
  total_tenants: number;
  active_tenants: number;
  total_users_estimate: number;
  active_subscriptions: number;
  trial_subscriptions: number;
  suspended_subscriptions: number;
  new_signups: { today: number; last_7d: number; last_30d: number };
  mrr: string;
  revenue_this_month: string;
  payments_available: boolean;
  plans_total: number;
  plans_expiring_soon: Array<{
    tenant_id: number;
    tenant_name: string;
    product_slug: string;
    plan_code: string;
    status: string;
    renewal_date: string | null;
    trial_end: string | null;
  }>;
  signups_series: Array<{ date: string; signups: number }>;
  plan_distribution: Array<{ plan_code: string; plan_name: string; count: number }>;
  recent_activity: Array<{
    id: number;
    action: string;
    actor_email: string;
    target_type: string;
    target_id: string;
    product_slug: string;
    before: Record<string, unknown>;
    after: Record<string, unknown>;
    created_at: string;
  }>;
  products: Array<{
    id: number;
    slug: string;
    name: string;
    status: string;
    health_status: string;
    last_synced_at: string | null;
    tenants_count: number;
  }>;
}
