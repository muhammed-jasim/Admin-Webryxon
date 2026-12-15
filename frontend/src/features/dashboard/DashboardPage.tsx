import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import AppsOutlinedIcon from '@mui/icons-material/AppsOutlined';
import EventRepeatOutlinedIcon from '@mui/icons-material/EventRepeatOutlined';
import PeopleOutlinedIcon from '@mui/icons-material/PeopleOutlined';
import PersonAddOutlinedIcon from '@mui/icons-material/PersonAddOutlined';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import SubscriptionsOutlinedIcon from '@mui/icons-material/SubscriptionsOutlined';
import SyncOutlinedIcon from '@mui/icons-material/SyncOutlined';
import { LineChart } from '@mui/x-charts';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import api, { extractErrorMessage } from '../../services/api';
import { showSnackbar } from '../../app/uiSlice';
import { isSuperAdmin } from '../auth/authSlice';
import PageHeader from '../../components/common/PageHeader';
import StatusChip from '../../components/common/StatusChip';
import { EmptyStateView, ErrorStateView, LoadingView } from '../../components/common/StateViews';
import { formatCurrency, formatDate, formatRelative, prettyStatus } from '../../utils/format';
import type { DashboardStats } from '../../types/api';

const PIE_COLORS = ['#1F665A', '#3E7D6E', '#7FA79B', '#38685B', '#A8BFB7', '#94A3B8'];

/** Animated count-up (rAF, ease-out); respects prefers-reduced-motion. */
function AnimatedNumber({
  value,
  format = (n: number) => String(Math.round(n)),
}: {
  value: number;
  format?: (n: number) => string;
}) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || value === 0) {
      setDisplay(value);
      return undefined;
    }
    let raf = 0;
    const start = performance.now();
    const duration = 850;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(value * eased);
      if (progress < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{format(display)}</>;
}

function StatCard({
  icon,
  label,
  value,
  hint,
  tint,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  hint?: string;
  tint: string;
}) {
  return (
    <Card sx={{ height: '100%' }}>
      <CardContent sx={{ p: { xs: 1.5, sm: 2 }, '&:last-child': { pb: { xs: 1.5, sm: 2 } } }}>
        <Stack direction="row" spacing={1.25} alignItems="flex-start">
          <Box
            sx={{
              width: { xs: 36, sm: 44 },
              height: { xs: 36, sm: 44 },
              borderRadius: 2.5,
              bgcolor: tint,
              color: 'primary.main',
              // Hidden on phones: at ~170px/card the icon took half the width
              // and forced label/hint to wrap onto 2–3 lines each.
              display: { xs: 'none', sm: 'flex' },
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              '& .MuiSvgIcon-root': { fontSize: { xs: '1.15rem', sm: '1.5rem' } },
            }}
          >
            {icon}
          </Box>
          <Stack spacing={0.25} sx={{ minWidth: 0 }}>
            <Typography variant="h5" sx={{ fontSize: { xs: '1.25rem', sm: '1.5rem' }, lineHeight: 1.15 }}>
              {value}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {label}
            </Typography>
            {hint && (
              <Typography variant="caption" color="text.secondary">
                {hint}
              </Typography>
            )}
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

/**
 * Plan-distribution donut drawn as plain SVG so the ring is centered by
 * construction (cx=cy in a square viewBox, container aspect-ratio 1) —
 * the MUI X pie plot area kept offsetting the donut from the card center.
 */
function PlanDonut({
  data,
  total,
}: {
  data: Array<{ id: number; value: number; label: string; color: string }>;
  total: number;
}) {
  const R = 80;
  const CIRC = 2 * Math.PI * R;
  const GAP = 3;
  let acc = 0;
  return (
    <Box
      sx={{
        position: 'relative',
        // alignSelf (not mx:auto) — auto margins don't center flex items
        // in a column Stack; this centers the donut in the card at all widths.
        alignSelf: 'center',
        width: { xs: 190, sm: 220 },
        maxWidth: '100%',
        aspectRatio: '1 / 1',
        flexShrink: 0,
      }}
    >
      <svg
        viewBox="0 0 200 200"
        width="100%"
        height="100%"
        role="img"
        aria-label={data.map((d) => `${d.label}: ${d.value}`).join(', ')}
        style={{ display: 'block' }}
      >
        <g transform="rotate(-90 100 100)">
          {data.map((d) => {
            const frac = total > 0 ? d.value / total : 0;
            const len = Math.max(frac * CIRC - GAP, 0);
            const offset = -acc;
            acc += frac * CIRC;
            return (
              <circle
                key={d.id}
                cx="100"
                cy="100"
                r={R}
                fill="none"
                stroke={d.color}
                strokeWidth={34}
                strokeDasharray={`${len} ${CIRC - len}`}
                strokeDashoffset={offset}
                style={{ transition: 'stroke-dasharray 600ms ease, stroke-dashoffset 600ms ease' }}
              />
            );
          })}
        </g>
      </svg>
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          pointerEvents: 'none',
        }}
      >
        <Typography variant="h5" sx={{ lineHeight: 1.1 }}>
          {total}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          subscriptions
        </Typography>
      </Box>
    </Box>
  );
}

export default function DashboardPage() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const user = useSelector((state: RootState) => state.auth.user);
  const productSlug = useSelector((state: RootState) => state.ui.productSlug);
  const canManage = user?.role === 'super_admin' || user?.role === 'admin';
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncingSlug, setSyncingSlug] = useState<string | null>(null);
  const theme = useTheme();
  const isSmall = useMediaQuery(theme.breakpoints.down('sm'));

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<DashboardStats>('/dashboard/stats/', {
        params: productSlug && productSlug !== 'all' ? { product: productSlug } : undefined,
      });
      setStats(res.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load dashboard.'));
    } finally {
      setLoading(false);
    }
  }, [productSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSync = async (slug: string) => {
    setSyncingSlug(slug);
    try {
      const res = await api.post(`/products/${slug}/sync/`);
      const sync = (res.data as { sync?: { tenants_upserted?: number } }).sync;
      dispatch(showSnackbar({
        message: `Sync complete — ${sync?.tenants_upserted ?? 0} tenant(s) updated.`,
        severity: 'success',
      }));
      await load();
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Sync failed.'), severity: 'error' }));
    } finally {
      setSyncingSlug(null);
    }
  };

  const chartData = useMemo(() => {
    if (!stats) return { dates: [] as string[], counts: [] as number[] };
    return {
      // Short category labels ("12 Nov") keep the mobile axis readable;
      // the underlying series date stays ISO in the API payload.
      dates: stats.signups_series.map((d) => {
        const date = new Date(d.date);
        return Number.isNaN(date.getTime())
          ? d.date
          : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      }),
      counts: stats.signups_series.map((d) => d.signups),
    };
  }, [stats]);

  const pieData = useMemo(
    () =>
      (stats?.plan_distribution ?? []).map((row, idx) => ({
        id: idx,
        value: row.count,
        label: row.plan_name,
        color: PIE_COLORS[idx % PIE_COLORS.length],
      })),
    [stats]
  );

  if (loading && !stats) {
    return (
      <Stack spacing={2.5}>
        <PageHeader title="Dashboard" subtitle="Overview across your Webryxon products." />
        <LoadingView rows={4} />
      </Stack>
    );
  }
  if (error && !stats) {
    return (
      <Stack spacing={2.5}>
        <PageHeader title="Dashboard" />
        <ErrorStateView message={error} onRetry={() => void load()} />
      </Stack>
    );
  }
  if (!stats) return null;

  const expiringCount = stats.plans_expiring_soon.length;
  const pieTotal = pieData.reduce((sum, d) => sum + d.value, 0);
  const hasAnyData = stats.total_tenants > 0 || stats.products.length > 0;

  return (
    <Stack spacing={2.5}>
      <PageHeader
        title="Dashboard"
        subtitle={
          productSlug === 'all'
            ? 'All products · synced mirrors, updated on each product sync.'
            : `Filtered to ${productSlug}. Switch product in the top bar to change scope.`
        }
        actions={
          <Button variant="outlined" startIcon={<RefreshOutlinedIcon fontSize="small" />} onClick={() => void load()} disabled={loading}>
            Refresh
          </Button>
        }
      />

      {!hasAnyData && (
        <EmptyStateView
          title="No products yet"
          description="Add your first product (Webryxon ERP is preconfigured with a seed command) and run a sync to see tenants, plans and subscriptions here."
          action={
            <Button variant="contained" onClick={() => navigate('/products')}>
              Go to Products
            </Button>
          }
        />
      )}

      <Grid container spacing={1.5}>
        <Grid item xs={6} lg={3}>
          <StatCard icon={<PeopleOutlinedIcon />} label="Total companies" value={<AnimatedNumber value={stats.total_tenants} />} hint={`${stats.active_tenants} active · ~${stats.total_users_estimate} users`} tint="action.hover" />
        </Grid>
        <Grid item xs={6} lg={3}>
          <StatCard icon={<SubscriptionsOutlinedIcon />} label="Active subscriptions" value={<AnimatedNumber value={stats.active_subscriptions} />} hint={`${stats.trial_subscriptions} on trial`} tint="action.hover" />
        </Grid>
        <Grid item xs={6} lg={3}>
          <StatCard icon={<PersonAddOutlinedIcon />} label="New signups (7d)" value={<AnimatedNumber value={stats.new_signups.last_7d} />} hint={`${stats.new_signups.today} today · ${stats.new_signups.last_30d} / 30d`} tint="action.hover" />
        </Grid>
        <Grid item xs={6} lg={3}>
          <StatCard icon={<AccountBalanceWalletOutlinedIcon />} label="MRR (estimate)" value={<AnimatedNumber value={Number(stats.mrr) || 0} format={(n) => formatCurrency(n)} />} hint="Plan prices × active subs" tint="action.hover" />
        </Grid>
      </Grid>

      <Grid container spacing={2}>
        <Grid item xs={12} lg={7}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack spacing={1.5}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="subtitle1">Signups — last 30 days</Typography>
                  <Chip label={`${stats.new_signups.last_30d} total`} size="small" variant="outlined" />
                </Stack>
                {chartData.counts.some((n) => n > 0) ? (
                  <LineChart
                    height={isSmall ? 180 : 215}
                    margin={{ top: 16, bottom: 26, left: 34, right: 16 }}
                    series={[{ data: chartData.counts, label: 'Signups', color: '#1F665A', showMark: false, area: true }]}
                    xAxis={[
                      {
                        data: chartData.dates,
                        scaleType: 'band',
                        tickLabelStyle: { fontSize: 10 },
                        tickMinStep: 5,
                      },
                    ]}
                    grid={{ horizontal: true }}
                    slotProps={{ legend: { hidden: true } }}
                  />
                ) : (
                  <EmptyStateView title="No signups in this window" description="New company signups will chart here after the first ERP sync." />
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} lg={5}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack spacing={1.5}>
                <Typography variant="subtitle1">Plan distribution</Typography>
                {pieData.length > 0 ? (
                  <>
                    {/* SVG donut centered in its square box; our own wrapping
                        legend with counts/shares sits under it. */}
                    <PlanDonut data={pieData} total={pieTotal} />
                    <Stack direction="row" spacing={1.25} flexWrap="wrap" useFlexGap justifyContent="center">
                      {pieData.map((d) => (
                        <Stack key={d.id} direction="row" spacing={0.75} alignItems="center">
                          <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: d.color, flexShrink: 0 }} />
                          <Typography variant="body2">{d.label}</Typography>
                          <Typography variant="body2" color="text.secondary">
                            {d.value} · {pieTotal > 0 ? Math.round((d.value / pieTotal) * 100) : 0}%
                          </Typography>
                        </Stack>
                      ))}
                    </Stack>
                  </>
                ) : (
                  <EmptyStateView title="No subscriptions yet" description="Plan mix appears once tenants are synced." />
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Stack spacing={1.5}>
            <Typography variant="subtitle1">Quick actions</Typography>
            <Grid container spacing={1.5}>
              <Grid item xs={6} md={3}>
                <Button
                  variant="contained"
                  fullWidth
                  startIcon={<SyncOutlinedIcon fontSize="small" />}
                  disabled={!canManage || !stats.products.length}
                  onClick={() => stats.products[0] && void handleSync(stats.products[0].slug)}
                  sx={{ justifyContent: 'flex-start', px: { xs: 1, sm: 2 }, fontSize: { xs: '0.75rem', sm: '0.8125rem' }, whiteSpace: 'nowrap' }}
                >
                  Sync products
                </Button>
              </Grid>
              <Grid item xs={6} md={3}>
                <Button variant="outlined" fullWidth startIcon={<PeopleOutlinedIcon fontSize="small" />} onClick={() => navigate('/users')} sx={{ justifyContent: 'flex-start', px: { xs: 1, sm: 2 }, fontSize: { xs: '0.75rem', sm: '0.8125rem' }, whiteSpace: 'nowrap' }}>
                  View users
                </Button>
              </Grid>
              <Grid item xs={6} md={3}>
                <Button variant="outlined" fullWidth startIcon={<AppsOutlinedIcon fontSize="small" />} onClick={() => navigate('/products')} sx={{ justifyContent: 'flex-start', px: { xs: 1, sm: 2 }, fontSize: { xs: '0.75rem', sm: '0.8125rem' }, whiteSpace: 'nowrap' }}>
                  Manage products
                </Button>
              </Grid>
              <Grid item xs={6} md={3}>
                <Button variant="outlined" fullWidth startIcon={<EventRepeatOutlinedIcon fontSize="small" />} onClick={() => navigate('/security')} sx={{ justifyContent: 'flex-start', px: { xs: 1, sm: 2 }, fontSize: { xs: '0.75rem', sm: '0.8125rem' }, whiteSpace: 'nowrap' }}>
                  Security &amp; 2FA
                </Button>
              </Grid>
            </Grid>
          </Stack>
        </CardContent>
      </Card>

      <Grid container spacing={2}>
        <Grid item xs={12} lg={5}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack spacing={1.5}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="subtitle1">Products & health</Typography>
                  <IconButton size="small" aria-label="Open products" onClick={() => navigate('/products')}>
                    <AppsOutlinedIcon fontSize="small" />
                  </IconButton>
                </Stack>
                {stats.products.length === 0 ? (
                  <EmptyStateView title="No products registered" action={<Button size="small" variant="contained" onClick={() => navigate('/products')}>Add product</Button>} />
                ) : (
                  <List disablePadding>
                    {stats.products.map((product) => (
                      <ListItem key={product.id} divider sx={{ px: 0, alignItems: 'flex-start' }}>
                        <ListItemText
                          sx={{ minWidth: 0 }}
                          primary={
                            <Typography variant="body2" fontWeight={600} noWrap>
                              {product.name}
                            </Typography>
                          }
                          secondaryTypographyProps={{ component: 'div' }}
                          secondary={
                            <Stack spacing={0.75} sx={{ mt: 0.5 }}>
                              <Typography variant="body2" color="text.secondary">
                                {`${product.tenants_count} tenant(s) · synced ${formatRelative(product.last_synced_at)}`}
                              </Typography>
                              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                                <StatusChip status={product.health_status} />
                                <StatusChip status={product.status} />
                              </Stack>
                            </Stack>
                          }
                        />
                        {canManage && (
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={syncingSlug === product.slug ? <CircularProgress size={14} /> : <SyncOutlinedIcon fontSize="small" />}
                            onClick={() => void handleSync(product.slug)}
                            disabled={syncingSlug === product.slug}
                            sx={{ flexShrink: 0, alignSelf: 'center', ml: 1 }}
                          >
                            Sync
                          </Button>
                        )}
                      </ListItem>
                    ))}
                  </List>
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} lg={4}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack spacing={1.5}>
                <Typography variant="subtitle1">
                  Expiring soon {expiringCount > 0 && <Chip label={String(expiringCount)} color="warning" size="small" sx={{ ml: 0.5 }} />}
                </Typography>
                {stats.plans_expiring_soon.length === 0 ? (
                  <EmptyStateView title="Nothing expiring" description="Renewals and trial ends within 14 days will list here." />
                ) : (
                  <List disablePadding>
                    {stats.plans_expiring_soon.map((row, idx) => (
                      <ListItem key={`${row.tenant_id}-${idx}`} divider sx={{ px: 0 }}>
                        <ListItemText
                          sx={{ minWidth: 0 }}
                          primaryTypographyProps={{ noWrap: true }}
                          secondaryTypographyProps={{ noWrap: true }}
                          primary={row.tenant_name}
                          secondary={`${row.plan_code || 'No plan'} · ${row.renewal_date ? `renews ${formatDate(row.renewal_date)}` : `trial ends ${formatDate(row.trial_end)}`}`}
                        />
                        <Box sx={{ flexShrink: 0, ml: 1 }}>
                          <StatusChip status={row.status} />
                        </Box>
                      </ListItem>
                    ))}
                  </List>
                )}
                {expiringCount > 0 && (
                  <Button size="small" onClick={() => navigate('/users')} startIcon={<EventRepeatOutlinedIcon fontSize="small" />}>
                    Review in Users
                  </Button>
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} lg={3}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack spacing={1.5}>
                <Typography variant="subtitle1">Recent activity</Typography>
                {stats.recent_activity.length === 0 ? (
                  <EmptyStateView title="No activity yet" description="Admin actions will appear here." />
                ) : (
                  <List disablePadding>
                    {stats.recent_activity.slice(0, 6).map((entry) => (
                      <ListItem key={entry.id} divider sx={{ px: 0 }}>
                        <ListItemText
                          primary={prettyStatus(entry.action.replace(/\./g, ' '))}
                          secondary={`${entry.actor_email || 'System'} · ${formatRelative(entry.created_at)}${entry.product_slug ? ` · ${entry.product_slug}` : ''}`}
                          secondaryTypographyProps={{ noWrap: true }}
                          primaryTypographyProps={{ variant: 'body2', fontWeight: 500, noWrap: true }}
                        />
                      </ListItem>
                    ))}
                  </List>
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {isSuperAdmin(user) && (
        <Typography variant="caption" color="text.secondary">
          MRR is estimated from synced plan prices (₹0 until prices are set on plans). Recorded revenue arrives
          with the Payments step.
        </Typography>
      )}
    </Stack>
  );
}
