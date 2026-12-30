import type { Product, ProductEnvironment } from '../types/api';

export const ENV_ORDER: ProductEnvironment[] = ['production', 'test', 'staging', 'development'];

export function isLocalUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return lower.includes('127.0.0.1') || lower.includes('localhost') || lower.includes('0.0.0.0');
}

export function hostOf(url: string | null | undefined): string {
  if (!url) return 'Not configured';
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export function getEnvironmentLabel(environment: string | null | undefined, baseUrl?: string | null): string {
  const key = (environment || '').toLowerCase();
  if (key === 'production') return 'Production';
  if (key === 'test') return isLocalUrl(baseUrl) ? 'Local' : 'Test';
  if (key === 'staging') return 'Staging';
  if (key === 'development') return 'Local';
  if (!key) return 'Default';
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export function getShortEnvLabel(environment: string | null | undefined, baseUrl?: string | null): string {
  const key = (environment || '').toLowerCase();
  if (key === 'production') return 'Prod';
  if (key === 'test') return isLocalUrl(baseUrl) ? 'Local' : 'Test';
  if (key === 'staging') return 'Stage';
  if (key === 'development') return 'Local';
  return getEnvironmentLabel(environment, baseUrl);
}

/**
 * Derive product family name from a server entry name, e.g.
 * "Webryxon ERP — Production" -> "Webryxon ERP"
 * "Webryxon ERP — Test"       -> "Webryxon ERP"
 */
export function getProductBaseName(name: string): string {
  const cleaned = name
    .replace(/\s*[—–-]\s*(production|prod|test|staging|stage|development|dev|local)\s*$/i, '')
    .replace(/\s*\((production|prod|test|staging|stage|development|dev|local)\)\s*$/i, '')
    .trim();
  return cleaned || name.trim();
}

export function slugifyKey(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getProductGroupKey(product: Pick<Product, 'name' | 'slug'>): string {
  const base = getProductBaseName(product.name);
  return slugifyKey(base) || product.slug;
}

export function isSpeakAdapter(adapterKey: string | null | undefined): boolean {
  return (adapterKey || '').trim().toLowerCase() === 'speak';
}

export function getEntityLabels(adapterKey: string | null | undefined): {
  singular: string;
  plural: string;
  pluralLower: string;
  singularLower: string;
} {
  if (isSpeakAdapter(adapterKey)) {
    return {
      singular: 'User',
      plural: 'Users',
      pluralLower: 'users',
      singularLower: 'user',
    };
  }
  return {
    singular: 'Company',
    plural: 'Companies',
    pluralLower: 'companies',
    singularLower: 'company',
  };
}

export interface ProductGroup {
  key: string;
  name: string;
  adapterKey: string;
  servers: Product[];
  environments: Array<{
    envKey: string;
    label: string;
    server: Product;
  }>;
  healthyCount: number;
  totalCount: number;
  overallStatus: 'healthy' | 'warning' | 'unhealthy';
  statusLabel: string;
  summaryText: string;
  totalTenants: number;
  totalActiveSubs: number;
  totalPlans: number;
}

function envSortIndex(env: string): number {
  const idx = ENV_ORDER.indexOf(env as ProductEnvironment);
  return idx === -1 ? 99 : idx;
}

export function groupProducts(products: Product[]): ProductGroup[] {
  const map = new Map<string, Product[]>();
  for (const p of products) {
    const key = getProductGroupKey(p);
    const list = map.get(key) ?? [];
    list.push(p);
    map.set(key, list);
  }

  const groups: ProductGroup[] = [];
  for (const [key, list] of map.entries()) {
    const servers = [...list].sort(
      (a, b) => envSortIndex(a.environment) - envSortIndex(b.environment) || a.sort_order - b.sort_order
    );
    const name = getProductBaseName(servers[0].name);
    const totalCount = servers.length;
    const healthyCount = servers.filter((s) => s.health_status === 'healthy' && s.status === 'active').length;
    const anyUnhealthy = servers.some((s) => s.health_status === 'unhealthy');

    let overallStatus: ProductGroup['overallStatus'] = 'warning';
    let statusLabel = 'Attention';
    if (healthyCount === totalCount && totalCount > 0) {
      overallStatus = 'healthy';
      statusLabel = 'Healthy';
    } else if (anyUnhealthy) {
      overallStatus = 'unhealthy';
      statusLabel = 'Issue';
    }

    const totalTenants = servers.reduce((sum, s) => sum + (s.tenants_count || 0), 0);
    const totalActiveSubs = servers.reduce((sum, s) => sum + (s.active_subscriptions_count || 0), 0);
    const totalPlans = servers.reduce((sum, s) => sum + (s.plans_count || 0), 0);

    const envWord = totalCount === 1 ? 'environment' : 'environments';
    const summaryText = `${healthyCount}/${totalCount} ${envWord} healthy`;

    groups.push({
      key,
      name,
      adapterKey: servers[0].adapter_key || 'erp',
      servers,
      environments: servers.map((server) => ({
        envKey: server.environment,
        label: getEnvironmentLabel(server.environment, server.base_url),
        server,
      })),
      healthyCount,
      totalCount,
      overallStatus,
      statusLabel,
      summaryText,
      totalTenants,
      totalActiveSubs,
      totalPlans,
    });
  }

  return groups;
}
