import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  IconButton,
  InputAdornment,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import DeleteOutlineOutlinedIcon from '@mui/icons-material/DeleteOutlineOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import FavoriteOutlinedIcon from '@mui/icons-material/FavoriteOutlined';
import MoreVertOutlinedIcon from '@mui/icons-material/MoreVertOutlined';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import SyncOutlinedIcon from '@mui/icons-material/SyncOutlined';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { setProductEnv, showSnackbar } from '../../app/uiSlice';
import { isSuperAdmin } from '../auth/authSlice';
import api, { extractErrorMessage } from '../../services/api';
import { useTopBar } from '../../components/layout/TopBarContext';
import {
  AppCard,
  BottomSheet,
  EnvTag,
  FabButton,
  ListRow,
  SegmentedControl,
  StatusBadge,
} from '../../components/ui';
import { useConfirm } from '../../components/common/ConfirmDialog';
import { EmptyStateView, ErrorStateView, LoadingView } from '../../components/common/StateViews';
import { formatCurrency, formatDate, formatRelative } from '../../utils/format';
import {
  getEntityLabels,
  getEnvironmentLabel,
  getShortEnvLabel,
  groupProducts,
  hostOf,
} from '../../utils/products';
import ServerFormSheet from './ServerFormSheet';
import type { DashboardStats, Paginated, Plan, Product, Subscription, Tenant } from '../../types/api';

type HubSection = 'overview' | 'companies' | 'plans' | 'subscriptions';

/**
 * Product Hub:
 * Product (e.g. Webryxon ERP) > Environment (All | Production | Local | ...) > Details & actions.
 * Selected environment persists per product as the user navigates inside the product.
 */
export default function ProductHubPage() {
  const { groupKey } = useParams<{ groupKey: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const confirm = useConfirm();

  const user = useSelector((state: RootState) => state.auth.user);
  const canManage = user?.role === 'super_admin' || user?.role === 'admin';
  const canEditServer = isSuperAdmin(user);
  const storedEnv = useSelector((state: RootState) =>
    groupKey ? state.ui.selectedEnvByProduct[groupKey] || 'all' : 'all'
  );

  const activeSection = (searchParams.get('tab') as HubSection) || 'overview';
  const setActiveSection = (tab: HubSection) => {
    setSearchParams({ tab }, { replace: true });
  };

  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState<string | null>(null);

  // Scoped data
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  // Search/filters
  const [companySearch, setCompanySearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const searchTimerRef = useRef<number | null>(null);

  // Actions
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingServer, setEditingServer] = useState<Product | null>(null);
  const [detailServer, setDetailServer] = useState<Product | null>(null);

  useEffect(() => {
    if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    searchTimerRef.current = window.setTimeout(() => setDebouncedSearch(companySearch.trim()), 300);
    return () => {
      if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    };
  }, [companySearch]);

  const loadProducts = useCallback(async () => {
    setProductsLoading(true);
    setProductsError(null);
    try {
      const res = await api.get<Paginated<Product>>('/products/', { params: { page_size: 100 } });
      setAllProducts(res.data.results ?? []);
    } catch (err) {
      setProductsError(extractErrorMessage(err, 'Could not load product environments.'));
    } finally {
      setProductsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const groups = useMemo(() => groupProducts(allProducts), [allProducts]);
  const group = useMemo(() => groups.find((g) => g.key === groupKey) ?? null, [groups, groupKey]);
  const labels = getEntityLabels(group?.adapterKey);

  // Ensure storedEnv is valid for this product group
  const activeEnv = useMemo(() => {
    if (!group) return 'all';
    if (storedEnv === 'all') return 'all';
    if (group.environments.some((e) => e.envKey === storedEnv)) return storedEnv;
    return 'all';
  }, [group, storedEnv]);

  const selectedServer = useMemo(() => {
    if (!group || activeEnv === 'all') return null;
    return group.environments.find((e) => e.envKey === activeEnv)?.server ?? null;
  }, [group, activeEnv]);

  const targetServers = useMemo(() => {
    if (!group) return [];
    return selectedServer ? [selectedServer] : group.servers;
  }, [group, selectedServer]);

  const serverBySlug = useMemo(() => {
    const map = new Map<string, Product>();
    for (const s of group?.servers ?? []) map.set(s.slug, s);
    return map;
  }, [group]);

  const loadScopedData = useCallback(async () => {
    if (!group) return;
    setDataLoading(true);
    setDataError(null);

    try {
      const targetSlugs = targetServers.map((s) => s.slug);
      const isSingleServer = targetSlugs.length === 1;
      const coversAllRegistry = targetSlugs.length === allProducts.length;

      // Stats
      if (isSingleServer) {
        const statsRes = await api.get<DashboardStats>('/dashboard/stats/', {
          params: { product: targetSlugs[0] },
        });
        setStats(statsRes.data);
      } else if (coversAllRegistry) {
        const statsRes = await api.get<DashboardStats>('/dashboard/stats/');
        setStats(statsRes.data);
      } else {
        // Aggregate across this product's servers when multiple products exist
        const responses = await Promise.all(
          targetSlugs.map((slug) =>
            api.get<DashboardStats>('/dashboard/stats/', { params: { product: slug } })
          )
        );
        const first = responses[0]?.data;
        if (first) {
          setStats({
            ...first,
            product: 'all',
            total_tenants: responses.reduce((s, r) => s + r.data.total_tenants, 0),
            active_tenants: responses.reduce((s, r) => s + r.data.active_tenants, 0),
            total_users_estimate: responses.reduce((s, r) => s + r.data.total_users_estimate, 0),
            active_subscriptions: responses.reduce((s, r) => s + r.data.active_subscriptions, 0),
            trial_subscriptions: responses.reduce((s, r) => s + r.data.trial_subscriptions, 0),
            suspended_subscriptions: responses.reduce((s, r) => s + r.data.suspended_subscriptions, 0),
            mrr: String(responses.reduce((s, r) => s + (Number(r.data.mrr) || 0), 0)),
            plans_total: responses.reduce((s, r) => s + r.data.plans_total, 0),
            plans_expiring_soon: responses.flatMap((r) => r.data.plans_expiring_soon),
            products: responses.flatMap((r) => r.data.products),
          });
        }
      }

      // Tenants, Plans, Subscriptions (always scope per server slug so products never collide)
      if (isSingleServer || coversAllRegistry) {
        const productParam = isSingleServer ? { product: targetSlugs[0] } : {};
        const [tenantsRes, plansRes, subsRes] = await Promise.all([
          api.get<Paginated<Tenant>>('/tenants/', {
            params: {
              ...productParam,
              ...(debouncedSearch ? { search: debouncedSearch } : {}),
              ...(statusFilter ? { status: statusFilter } : {}),
              ordering: '-external_created_at',
              page_size: 100,
            },
          }),
          api.get<Paginated<Plan>>('/plans/', {
            params: { ...productParam, ordering: 'sort_order', page_size: 100 },
          }),
          api.get<Paginated<Subscription>>('/subscriptions/', {
            params: {
              ...productParam,
              ...(statusFilter ? { status: statusFilter } : {}),
              ordering: 'renewal_date',
              page_size: 100,
            },
          }),
        ]);
        setTenants(tenantsRes.data.results ?? []);
        setPlans(plansRes.data.results ?? []);
        setSubscriptions(subsRes.data.results ?? []);
      } else {
        const [tenantLists, planLists, subLists] = await Promise.all([
          Promise.all(
            targetSlugs.map((slug) =>
              api.get<Paginated<Tenant>>('/tenants/', {
                params: {
                  product: slug,
                  ...(debouncedSearch ? { search: debouncedSearch } : {}),
                  ...(statusFilter ? { status: statusFilter } : {}),
                  ordering: '-external_created_at',
                  page_size: 100,
                },
              })
            )
          ),
          Promise.all(
            targetSlugs.map((slug) =>
              api.get<Paginated<Plan>>('/plans/', {
                params: { product: slug, ordering: 'sort_order', page_size: 100 },
              })
            )
          ),
          Promise.all(
            targetSlugs.map((slug) =>
              api.get<Paginated<Subscription>>('/subscriptions/', {
                params: {
                  product: slug,
                  ...(statusFilter ? { status: statusFilter } : {}),
                  ordering: 'renewal_date',
                  page_size: 100,
                },
              })
            )
          ),
        ]);
        setTenants(tenantLists.flatMap((r) => r.data.results ?? []));
        setPlans(planLists.flatMap((r) => r.data.results ?? []));
        setSubscriptions(subLists.flatMap((r) => r.data.results ?? []));
      }
    } catch (err) {
      setDataError(extractErrorMessage(err, 'Could not load product data.'));
    } finally {
      setDataLoading(false);
    }
  }, [group, targetServers, allProducts.length, debouncedSearch, statusFilter]);

  useEffect(() => {
    void loadScopedData();
  }, [loadScopedData]);

  const handleSync = async (server: Product) => {
    setBusySlug(server.slug);
    try {
      const res = await api.post(`/products/${server.slug}/sync/`);
      const sync = (res.data as { sync?: { tenants_upserted?: number; plans_upserted?: number } }).sync;
      dispatch(
        showSnackbar({
          message: `Synced ${sync?.tenants_upserted ?? 0} ${labels.pluralLower} & ${sync?.plans_upserted ?? 0} plans.`,
          severity: 'success',
        })
      );
      await loadProducts();
      await loadScopedData();
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Sync failed.'), severity: 'error' }));
    } finally {
      setBusySlug(null);
    }
  };

  const handleHealthCheck = async (server: Product) => {
    setBusySlug(server.slug);
    try {
      const res = await api.post(`/products/${server.slug}/health-check/`);
      const healthy = (res.data as { healthy?: boolean }).healthy;
      dispatch(
        showSnackbar({
          message: healthy
            ? `${getEnvironmentLabel(server.environment, server.base_url)} is healthy.`
            : `${getEnvironmentLabel(server.environment, server.base_url)} reported an issue.`,
          severity: healthy ? 'success' : 'warning',
        })
      );
      await loadProducts();
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Health check failed.'), severity: 'error' }));
    } finally {
      setBusySlug(null);
    }
  };

  const handleDeleteServer = async (server: Product) => {
    const envLabel = getEnvironmentLabel(server.environment, server.base_url);
    const ok = await confirm({
      title: `Delete ${server.name}?`,
      scope: `${group?.name || server.name} · ${envLabel}`,
      message:
        'This removes the server entry and all mirrored companies, plans, and subscriptions from Webryxon Admin. The remote server itself is not affected.',
      confirmLabel: 'Delete server',
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/products/${server.slug}/`);
      dispatch(showSnackbar({ message: `${server.name} deleted.`, severity: 'success' }));
      setDetailServer(null);
      if (groupKey) dispatch(setProductEnv({ productKey: groupKey, env: 'all' }));
      await loadProducts();
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Could not delete server.'), severity: 'error' }));
    }
  };

  const handleExportCsv = async () => {
    try {
      const params: Record<string, string> = {};
      if (selectedServer) params.product = selectedServer.slug;
      if (debouncedSearch) params.search = debouncedSearch;
      if (statusFilter) params.status = statusFilter;
      const res = await api.get('/tenants/export/', { params, responseType: 'blob' });
      const url = URL.createObjectURL(res.data as Blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${groupKey || 'webryxon'}-${activeEnv}-companies.csv`;
      link.click();
      URL.revokeObjectURL(url);
      dispatch(showSnackbar({ message: 'CSV downloaded.', severity: 'success' }));
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Export failed.'), severity: 'error' }));
    }
  };

  const topRightAction = useMemo(
    () => (
      <Stack direction="row" spacing={0.25}>
        <IconButton
          aria-label="Refresh product data"
          onClick={() => {
            void loadProducts();
            void loadScopedData();
          }}
          disabled={dataLoading || productsLoading}
        >
          <RefreshOutlinedIcon />
        </IconButton>
        <IconButton aria-label="Product actions" onClick={(e) => setMenuAnchor(e.currentTarget)}>
          <MoreVertOutlinedIcon />
        </IconButton>
      </Stack>
    ),
    [loadProducts, loadScopedData, dataLoading, productsLoading]
  );

  useTopBar({
    title: group?.name || 'Product',
    subtitle: selectedServer
      ? `${getEnvironmentLabel(selectedServer.environment, selectedServer.base_url)} environment`
      : group
        ? `${group.totalCount} environments`
        : undefined,
    backTo: '/products',
    rightAction: topRightAction,
  });

  if (productsLoading && allProducts.length === 0) {
    return <LoadingView rows={4} />;
  }
  if (productsError && allProducts.length === 0) {
    return <ErrorStateView message={productsError} onRetry={() => void loadProducts()} />;
  }
  if (!group) {
    return (
      <EmptyStateView
        title="Product not found"
        description="This product may have been deleted or renamed."
        action={
          <Button variant="contained" onClick={() => navigate('/products')}>
            Back to Products
          </Button>
        }
      />
    );
  }

  const envOptions = [
    { value: 'all', label: 'All', count: group.totalCount },
    ...group.environments.map((env) => ({
      value: env.envKey,
      label: env.label,
    })),
  ];

  const sectionOptions = [
    { value: 'overview', label: 'Overview' },
    { value: 'companies', label: labels.plural, count: tenants.length },
    { value: 'plans', label: 'Plans', count: plans.length },
    { value: 'subscriptions', label: 'Subs', count: subscriptions.length },
  ];

  const showEnvTags = activeEnv === 'all';

  return (
    <Stack spacing={2.5}>
      {/* Sticky/top Environment Switcher */}
      <Stack spacing={1.5}>
        <SegmentedControl
          ariaLabel="Environment filter"
          options={envOptions}
          value={activeEnv}
          onChange={(env) => {
            if (groupKey) dispatch(setProductEnv({ productKey: groupKey, env }));
          }}
        />

        <SegmentedControl
          ariaLabel="Product section"
          options={sectionOptions}
          value={activeSection}
          onChange={(val) => setActiveSection(val as HubSection)}
          fullWidth
        />
      </Stack>

      {dataError && <ErrorStateView message={dataError} onRetry={() => void loadScopedData()} />}

      {/* OVERVIEW SECTION */}
      {activeSection === 'overview' && (
        <Stack spacing={2.5}>
          {stats && (
            <Box
              sx={{
                display: 'grid',
                gap: 1.5,
                gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
              }}
            >
              <StatTile
                label={group.adapterKey === 'speak' ? 'Total users' : labels.plural}
                value={String(stats.total_tenants)}
              />
              {group.adapterKey === 'speak' ? (
                <StatTile label="Active users" value={String(stats.active_tenants)} />
              ) : (
                <StatTile label="Active subs" value={String(stats.active_subscriptions)} />
              )}
              {group.adapterKey === 'speak' ? (
                <StatTile label="Active subs" value={String(stats.active_subscriptions)} />
              ) : (
                <StatTile label="Trials" value={String(stats.trial_subscriptions)} />
              )}
              <StatTile label="Est. MRR" value={formatCurrency(Number(stats.mrr) || 0)} />
            </Box>
          )}

          <Stack spacing={1}>
            <Typography variant="subtitle1">Environments</Typography>
            <AppCard padding={0}>
              {targetServers.map((srv, idx) => {
                const envLabel = getEnvironmentLabel(srv.environment, srv.base_url);
                const statusValue = srv.status !== 'active' ? srv.status : srv.health_status;
                return (
                  <ListRow
                    key={srv.id}
                    title={envLabel}
                    subtitle={`${hostOf(srv.base_url)} · ${
                      busySlug === srv.slug
                        ? 'Working…'
                        : srv.last_synced_at
                          ? `Synced ${formatRelative(srv.last_synced_at)}`
                          : 'Not synced'
                    }`}
                    badge={<StatusBadge status={statusValue} withDot />}
                    showChevron
                    divider={idx < targetServers.length - 1}
                    onClick={() => setDetailServer(srv)}
                  />
                );
              })}
            </AppCard>
          </Stack>

          {stats && stats.plans_expiring_soon.length > 0 && (
            <Stack spacing={1}>
              <Typography variant="subtitle1">Expiring soon</Typography>
              <AppCard padding={0}>
                {stats.plans_expiring_soon.slice(0, 5).map((item, idx) => {
                  const srv = serverBySlug.get(item.product_slug);
                  return (
                    <ListRow
                      key={`${item.tenant_id}-${idx}`}
                      title={item.tenant_name}
                      subtitle={`${item.plan_code || 'No plan'} · ${
                        item.renewal_date
                          ? `Renews ${formatDate(item.renewal_date)}`
                          : `Trial ends ${formatDate(item.trial_end)}`
                      }`}
                      tag={
                        showEnvTags && srv ? (
                          <EnvTag
                            label={getShortEnvLabel(srv.environment, srv.base_url)}
                            environment={srv.environment}
                          />
                        ) : undefined
                      }
                      badge={<StatusBadge status={item.status} />}
                      divider={idx < Math.min(stats.plans_expiring_soon.length, 5) - 1}
                      onClick={() => navigate(`/users/${item.tenant_id}`)}
                    />
                  );
                })}
              </AppCard>
            </Stack>
          )}
        </Stack>
      )}

      {/* COMPANIES SECTION */}
      {activeSection === 'companies' && (
        <Stack spacing={2}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <TextField
              placeholder={
                group.adapterKey === 'speak'
                  ? 'Search name, email, language…'
                  : 'Search company, owner, email…'
              }
              value={companySearch}
              onChange={(e) => setCompanySearch(e.target.value)}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchOutlinedIcon fontSize="small" color="action" />
                    </InputAdornment>
                  ),
                },
              }}
              sx={{ flex: 1 }}
            />
            <TextField
              select
              label="Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              sx={{ width: { xs: '100%', sm: 180 } }}
            >
              <MenuItem value="">All statuses</MenuItem>
              <MenuItem value="active">Active</MenuItem>
              <MenuItem value="trial">Trial</MenuItem>
              <MenuItem value="trial_expired">Trial expired</MenuItem>
              <MenuItem value="suspended">Suspended</MenuItem>
              <MenuItem value="expired">Expired</MenuItem>
            </TextField>
          </Stack>

          {dataLoading && tenants.length === 0 ? (
            <LoadingView rows={4} />
          ) : tenants.length === 0 ? (
            <EmptyStateView
              title={`No ${labels.pluralLower} found`}
              description={
                debouncedSearch || statusFilter
                  ? 'Try clearing your search or status filter.'
                  : `Sync an environment server to pull ${labels.pluralLower}.`
              }
            />
          ) : (
            <AppCard padding={0}>
              {tenants.map((tenant, idx) => {
                const srv = serverBySlug.get(tenant.product_slug);
                const planLabel =
                  tenant.subscription?.plan?.name || tenant.subscription?.plan_code || 'No plan';
                return (
                  <ListRow
                    key={tenant.id}
                    title={tenant.name}
                    subtitle={`${tenant.owner_email || tenant.owner_name || 'No owner'} · ${planLabel}`}
                    tag={
                      showEnvTags && srv ? (
                        <EnvTag
                          label={getShortEnvLabel(srv.environment, srv.base_url)}
                          environment={srv.environment}
                        />
                      ) : undefined
                    }
                    badge={<StatusBadge status={tenant.subscription?.status || (tenant.is_active ? 'active' : 'inactive')} />}
                    showChevron
                    divider={idx < tenants.length - 1}
                    onClick={() => navigate(`/users/${tenant.id}`)}
                  />
                );
              })}
            </AppCard>
          )}
        </Stack>
      )}

      {/* PLANS SECTION */}
      {activeSection === 'plans' && (
        <Stack spacing={2}>
          {dataLoading && plans.length === 0 ? (
            <LoadingView rows={3} />
          ) : plans.length === 0 ? (
            <EmptyStateView
              title="No plans found"
              description="Sync an environment server to mirror its subscription plans."
            />
          ) : (
            <AppCard padding={0}>
              {plans.map((plan, idx) => {
                const srv = serverBySlug.get(plan.product_slug);
                return (
                  <ListRow
                    key={plan.id}
                    title={plan.name}
                    subtitle={`${formatCurrency(plan.monthly_price, plan.currency)}/mo · ${plan.tenants_count} ${labels.pluralLower}`}
                    tag={
                      showEnvTags && srv ? (
                        <EnvTag
                          label={getShortEnvLabel(srv.environment, srv.base_url)}
                          environment={srv.environment}
                        />
                      ) : undefined
                    }
                    badge={<StatusBadge status={plan.status} />}
                    showChevron
                    divider={idx < plans.length - 1}
                    onClick={() => navigate(`/plans/${plan.id}`)}
                  />
                );
              })}
            </AppCard>
          )}
        </Stack>
      )}

      {/* SUBSCRIPTIONS SECTION */}
      {activeSection === 'subscriptions' && (
        <Stack spacing={2}>
          <TextField
            select
            label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            sx={{ maxWidth: { sm: 220 } }}
          >
            <MenuItem value="">All statuses</MenuItem>
            <MenuItem value="active">Active</MenuItem>
            <MenuItem value="trial">Trial</MenuItem>
            <MenuItem value="trial_expired">Trial expired</MenuItem>
            <MenuItem value="suspended">Suspended</MenuItem>
            <MenuItem value="expired">Expired</MenuItem>
            <MenuItem value="cancelled">Cancelled</MenuItem>
          </TextField>

          {dataLoading && subscriptions.length === 0 ? (
            <LoadingView rows={4} />
          ) : subscriptions.length === 0 ? (
            <EmptyStateView title="No subscriptions found" />
          ) : (
            <AppCard padding={0}>
              {subscriptions.map((sub, idx) => {
                const srv = serverBySlug.get(sub.product_slug);
                const planName = sub.plan?.name || sub.plan_code || 'No plan';
                const dateText = sub.renewal_date
                  ? `Renews ${formatDate(sub.renewal_date)}`
                  : sub.trial_end
                    ? `Trial ends ${formatDate(sub.trial_end)}`
                    : 'No renewal date';
                return (
                  <ListRow
                    key={sub.id}
                    title={sub.tenant_name}
                    subtitle={`${planName} · ${dateText}`}
                    tag={
                      showEnvTags && srv ? (
                        <EnvTag
                          label={getShortEnvLabel(srv.environment, srv.base_url)}
                          environment={srv.environment}
                        />
                      ) : undefined
                    }
                    badge={<StatusBadge status={sub.status} />}
                    showChevron
                    divider={idx < subscriptions.length - 1}
                    onClick={() => navigate(`/users/${sub.tenant_id}`)}
                  />
                );
              })}
            </AppCard>
          )}
        </Stack>
      )}

      {/* Overflow Menu */}
      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => setMenuAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {canManage &&
          targetServers.map((srv) => (
            <MenuItem
              key={`sync-${srv.slug}`}
              onClick={() => {
                setMenuAnchor(null);
                void handleSync(srv);
              }}
            >
              <ListItemIcon>
                <SyncOutlinedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText>
                Sync {getEnvironmentLabel(srv.environment, srv.base_url)}
              </ListItemText>
            </MenuItem>
          ))}
        <MenuItem
          onClick={() => {
            setMenuAnchor(null);
            void handleExportCsv();
          }}
        >
          <ListItemIcon>
            <DownloadOutlinedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>Export {labels.pluralLower} CSV</ListItemText>
        </MenuItem>
        {canEditServer && (
          <MenuItem
            onClick={() => {
              setMenuAnchor(null);
              setEditingServer(null);
              setFormOpen(true);
            }}
          >
            <ListItemIcon>
              <AddOutlinedIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>Add environment</ListItemText>
          </MenuItem>
        )}
      </Menu>

      {/* Environment Server Detail Bottom Sheet */}
      <BottomSheet
        open={Boolean(detailServer)}
        onClose={() => setDetailServer(null)}
        title={detailServer ? getEnvironmentLabel(detailServer.environment, detailServer.base_url) : 'Server'}
        subtitle={detailServer?.name}
        footer={
          detailServer && (
            <>
              {canManage && (
                <Button
                  variant="outlined"
                  startIcon={<FavoriteOutlinedIcon fontSize="small" />}
                  disabled={busySlug === detailServer.slug}
                  onClick={() => void handleHealthCheck(detailServer)}
                >
                  Health
                </Button>
              )}
              {canManage && (
                <Button
                  variant="contained"
                  startIcon={<SyncOutlinedIcon fontSize="small" />}
                  disabled={busySlug === detailServer.slug}
                  onClick={() => void handleSync(detailServer)}
                >
                  {busySlug === detailServer.slug ? 'Syncing…' : 'Sync'}
                </Button>
              )}
            </>
          )
        }
      >
        {detailServer && (
          <Stack spacing={2}>
            {!detailServer.has_api_key ? (
              <Alert severity="warning">API key not configured — add one in Edit server.</Alert>
            ) : detailServer.health_detail ? (
              <Alert
                severity={
                  detailServer.health_status === 'healthy'
                    ? 'success'
                    : detailServer.health_status === 'unhealthy'
                      ? 'error'
                      : 'info'
                }
              >
                {detailServer.health_detail}
              </Alert>
            ) : null}

            <Stack spacing={1.25}>
              <DetailLine label="Host" value={hostOf(detailServer.base_url)} mono />
              <DetailLine label="API URL" value={detailServer.base_url || 'Not configured'} mono />
              <DetailLine label="API key" value={detailServer.has_api_key ? detailServer.api_key_masked : 'Not set'} mono />
              <DetailLine label="Status" value={detailServer.status} />
              <DetailLine label={labels.plural} value={String(detailServer.tenants_count)} />
              <DetailLine label="Active subs" value={String(detailServer.active_subscriptions_count)} />
              <DetailLine label="Plans" value={String(detailServer.plans_count)} />
              <DetailLine label="Last synced" value={formatRelative(detailServer.last_synced_at)} />
            </Stack>

            {canEditServer && (
              <Stack direction="row" spacing={1} sx={{ pt: 1 }}>
                <Button
                  variant="outlined"
                  startIcon={<EditOutlinedIcon fontSize="small" />}
                  sx={{ flex: 1 }}
                  onClick={() => {
                    const target = detailServer;
                    setDetailServer(null);
                    setEditingServer(target);
                    setFormOpen(true);
                  }}
                >
                  Edit server
                </Button>
                <Button
                  variant="outlined"
                  color="error"
                  startIcon={<DeleteOutlineOutlinedIcon fontSize="small" />}
                  sx={{ flex: 1 }}
                  onClick={() => void handleDeleteServer(detailServer)}
                >
                  Delete
                </Button>
              </Stack>
            )}
          </Stack>
        )}
      </BottomSheet>

      {canEditServer && (
        <FabButton
          icon={<AddOutlinedIcon />}
          ariaLabel="Add environment"
          onClick={() => {
            setEditingServer(null);
            setFormOpen(true);
          }}
        />
      )}

      <ServerFormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        server={editingServer}
        defaultNamePrefix={group.name}
        defaultAdapterKey={group.adapterKey}
        onSaved={() => {
          void loadProducts();
          void loadScopedData();
        }}
      />
    </Stack>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <AppCard padding={2}>
      <Stack spacing={0.25}>
        <Typography variant="caption" color="text.secondary" noWrap>
          {label}
        </Typography>
        <Typography variant="h5" noWrap>
          {value}
        </Typography>
      </Stack>
    </AppCard>
  );
}

function DetailLine({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <Stack direction="row" justifyContent="space-between" spacing={2} alignItems="baseline">
      <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>
        {label}
      </Typography>
      <Typography
        variant="body2"
        fontWeight={500}
        sx={{
          textAlign: 'right',
          minWidth: 0,
          overflowWrap: 'anywhere',
          fontFamily: mono ? 'monospace' : undefined,
        }}
      >
        {value}
      </Typography>
    </Stack>
  );
}
