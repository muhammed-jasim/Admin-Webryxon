import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  Collapse,
  Divider,
  IconButton,
  Stack,
  Typography,
} from '@mui/material';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import ExpandMoreOutlinedIcon from '@mui/icons-material/ExpandMoreOutlined';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import type { RootState } from '../../app/store';
import api, { extractErrorMessage } from '../../services/api';
import { isSuperAdmin } from '../auth/authSlice';
import { useTopBar } from '../../components/layout/TopBarContext';
import { AppCard, FabButton, ListRow, StatusBadge } from '../../components/ui';
import { EmptyStateView, ErrorStateView, LoadingView } from '../../components/common/StateViews';
import { formatCurrency, formatDate } from '../../utils/format';
import { getEntityLabels, groupProducts } from '../../utils/products';
import ServerFormSheet from '../products/ServerFormSheet';
import type { DashboardStats, Paginated, Product } from '../../types/api';

/**
 * Home Screen:
 * - Simple product cards showing only Name, Overall status indicator, and summary ("2/2 environments healthy").
 * - Tapping a product opens its Product Hub with environments.
 * - Minimal global snapshot + expandable secondary details (trends & expiring).
 */
export default function DashboardPage() {
  const navigate = useNavigate();
  const user = useSelector((state: RootState) => state.auth.user);
  const canCreate = isSuperAdmin(user);

  const [products, setProducts] = useState<Product[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showInsights, setShowInsights] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [productsRes, statsRes] = await Promise.all([
        api.get<Paginated<Product>>('/products/', { params: { page_size: 100 } }),
        api.get<DashboardStats>('/dashboard/stats/'),
      ]);
      setProducts(productsRes.data.results ?? []);
      setStats(statsRes.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const topRightAction = useMemo(
    () => (
      <IconButton aria-label="Refresh home" onClick={() => void load()} disabled={loading}>
        <RefreshOutlinedIcon />
      </IconButton>
    ),
    [load, loading]
  );

  useTopBar({
    title: 'Home',
    rightAction: topRightAction,
  });

  const productGroups = useMemo(() => groupProducts(products), [products]);

  if (loading && products.length === 0 && !stats) {
    return <LoadingView rows={3} />;
  }

  if (error && products.length === 0 && !stats) {
    return <ErrorStateView message={error} onRetry={() => void load()} />;
  }

  return (
    <Stack spacing={3}>
      {/* Products Section */}
      <Stack spacing={1.5}>
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Typography variant="h5">Products</Typography>
          <Button size="small" onClick={() => navigate('/products')}>
            All servers
          </Button>
        </Stack>

        {productGroups.length === 0 ? (
          <EmptyStateView
            title="No products yet"
            description="Add your first product server to manage environments, companies, and plans."
            action={
              canCreate ? (
                <Button variant="contained" onClick={() => setCreateOpen(true)}>
                  Add server
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Box
            sx={{
              display: 'grid',
              gap: 1.5,
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
            }}
          >
            {productGroups.map((group) => {
              const tone =
                group.overallStatus === 'healthy'
                  ? 'green'
                  : group.overallStatus === 'unhealthy'
                    ? 'red'
                    : 'amber';
              const labels = getEntityLabels(group.adapterKey);
              const countWord = group.totalTenants === 1 ? labels.singularLower : labels.pluralLower;
              return (
                <AppCard
                  key={group.key}
                  onClick={() => navigate(`/products/group/${group.key}`)}
                  padding={2}
                >
                  <Stack spacing={1}>
                    <Stack direction="row" spacing={1.5} alignItems="center" justifyContent="space-between">
                      <Typography variant="h6" noWrap sx={{ minWidth: 0, flex: 1 }}>
                        {group.name}
                      </Typography>
                      <StatusBadge tone={tone} label={group.statusLabel} withDot />
                    </Stack>
                    <Typography variant="body2" color="text.secondary" noWrap>
                      {group.summaryText} · {group.totalTenants} {countWord}
                    </Typography>
                  </Stack>
                </AppCard>
              );
            })}
          </Box>
        )}
      </Stack>

      {/* Calm global snapshot */}
      {stats && (
        <Stack spacing={1.5}>
          <Typography variant="subtitle1" color="text.secondary">
            Overview
          </Typography>
          <Box
            sx={{
              display: 'grid',
              gap: 1.5,
              gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
            }}
          >
            <MetricTile label="Accounts" value={String(stats.total_tenants)} hint={`${stats.active_tenants} active`} />
            <MetricTile label="Active subs" value={String(stats.active_subscriptions)} hint={`${stats.trial_subscriptions} on trial`} />
            <MetricTile label="New (7d)" value={String(stats.new_signups.last_7d)} hint={`${stats.new_signups.last_30d} in 30d`} />
            <MetricTile label="Est. MRR" value={formatCurrency(Number(stats.mrr) || 0)} hint="Active plans" />
          </Box>
        </Stack>
      )}

      {/* Secondary details tucked behind a tap */}
      {stats && (stats.plans_expiring_soon.length > 0 || stats.plan_distribution.length > 0) && (
        <AppCard padding={0}>
          <Box
            component="button"
            type="button"
            onClick={() => setShowInsights((v) => !v)}
            aria-expanded={showInsights}
            sx={{
              appearance: 'none',
              border: 'none',
              bgcolor: 'transparent',
              width: '100%',
              minHeight: 52,
              px: 2,
              py: 1.5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
              color: 'text.primary',
              fontFamily: 'inherit',
            }}
          >
            <Stack spacing={0.25} alignItems="flex-start" sx={{ minWidth: 0 }}>
              <Typography variant="subtitle2">Renewals &amp; plan breakdown</Typography>
              <Typography variant="caption" color="text.secondary">
                {stats.plans_expiring_soon.length} expiring soon · {stats.plan_distribution.length} plan tiers
              </Typography>
            </Stack>
            <ExpandMoreOutlinedIcon
              sx={{
                color: 'text.secondary',
                transform: showInsights ? 'rotate(180deg)' : 'none',
                transition: 'transform 180ms ease',
              }}
            />
          </Box>

          <Collapse in={showInsights}>
            <Divider />
            <Stack spacing={2} sx={{ p: 2 }}>
              {stats.plan_distribution.length > 0 && (
                <Stack spacing={1}>
                  <Typography variant="caption" color="text.secondary" fontWeight={600}>
                    PLAN DISTRIBUTION
                  </Typography>
                  <Stack spacing={0.75}>
                    {stats.plan_distribution.map((row) => (
                      <Stack key={row.plan_code} direction="row" justifyContent="space-between" alignItems="center">
                        <Typography variant="body2">{row.plan_name}</Typography>
                        <Typography variant="body2" fontWeight={600}>
                          {row.count}
                        </Typography>
                      </Stack>
                    ))}
                  </Stack>
                </Stack>
              )}

              {stats.plans_expiring_soon.length > 0 && (
                <Stack spacing={1}>
                  <Typography variant="caption" color="text.secondary" fontWeight={600}>
                    EXPIRING WITHIN 14 DAYS
                  </Typography>
                  <Box sx={{ mx: -2 }}>
                    {stats.plans_expiring_soon.slice(0, 5).map((item, idx) => (
                      <ListRow
                        key={`${item.tenant_id}-${idx}`}
                        title={item.tenant_name}
                        subtitle={`${item.plan_code || 'No plan'} · ${
                          item.renewal_date
                            ? `Renews ${formatDate(item.renewal_date)}`
                            : `Trial ends ${formatDate(item.trial_end)}`
                        }`}
                        badge={<StatusBadge status={item.status} />}
                        onClick={() => navigate(`/users/${item.tenant_id}`)}
                        divider={idx < Math.min(stats.plans_expiring_soon.length, 5) - 1}
                      />
                    ))}
                  </Box>
                </Stack>
              )}
            </Stack>
          </Collapse>
        </AppCard>
      )}

      {canCreate && (
        <FabButton
          icon={<AddOutlinedIcon />}
          ariaLabel="Add server"
          onClick={() => setCreateOpen(true)}
        />
      )}

      <ServerFormSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={(saved) => {
          void load();
          navigate(`/products/${saved.slug}`);
        }}
      />
    </Stack>
  );
}

function MetricTile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <AppCard padding={2}>
      <Stack spacing={0.5}>
        <Typography variant="caption" color="text.secondary" noWrap>
          {label}
        </Typography>
        <Typography variant="h5" noWrap>
          {value}
        </Typography>
        <Typography variant="caption" color="text.secondary" noWrap>
          {hint}
        </Typography>
      </Stack>
    </AppCard>
  );
}
