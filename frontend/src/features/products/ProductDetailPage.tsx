import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, IconButton, Stack, Typography } from '@mui/material';
import DeleteOutlineOutlinedIcon from '@mui/icons-material/DeleteOutlineOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import FavoriteOutlinedIcon from '@mui/icons-material/FavoriteOutlined';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import SyncOutlinedIcon from '@mui/icons-material/SyncOutlined';
import { useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { showSnackbar } from '../../app/uiSlice';
import { isSuperAdmin } from '../auth/authSlice';
import api, { extractErrorMessage } from '../../services/api';
import { useTopBar } from '../../components/layout/TopBarContext';
import { AppCard, ListRow, StatusBadge } from '../../components/ui';
import { useConfirm } from '../../components/common/ConfirmDialog';
import { ErrorStateView, LoadingView } from '../../components/common/StateViews';
import { formatCurrency, formatDate, formatRelative } from '../../utils/format';
import {
  getEntityLabels,
  getEnvironmentLabel,
  getProductBaseName,
  getProductGroupKey,
  hostOf,
} from '../../utils/products';
import ServerFormSheet from './ServerFormSheet';
import type { Paginated, Plan, Product, Tenant } from '../../types/api';

/**
 * Direct server/environment detail screen (/products/:slug).
 * Clean minimal layout with Edit BottomSheet + sticky Save/Cancel bar.
 */
export default function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const user = useSelector((state: RootState) => state.auth.user);
  const canManage = user?.role === 'super_admin' || user?.role === 'admin';
  const canEdit = isSuperAdmin(user);

  const [product, setProduct] = useState<Product | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'sync' | 'health' | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  const load = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    try {
      const [productRes, plansRes, tenantsRes] = await Promise.all([
        api.get<Product>(`/products/${slug}/`),
        api.get<Paginated<Plan>>('/plans/', { params: { product: slug, page_size: 50 } }),
        api.get<Paginated<Tenant>>('/tenants/', { params: { product: slug, page_size: 8, ordering: '-external_created_at' } }),
      ]);
      setProduct(productRes.data);
      setPlans(plansRes.data.results ?? []);
      setTenants(tenantsRes.data.results ?? []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load this server.'));
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  const topRightAction = useMemo(
    () => (
      <Stack direction="row" spacing={0.25}>
        <IconButton aria-label="Refresh server" onClick={() => void load()} disabled={loading}>
          <RefreshOutlinedIcon />
        </IconButton>
        {canEdit && product && (
          <IconButton aria-label="Edit server" onClick={() => setEditOpen(true)}>
            <EditOutlinedIcon />
          </IconButton>
        )}
      </Stack>
    ),
    [load, loading, canEdit, product]
  );

  const envLabel = product ? getEnvironmentLabel(product.environment, product.base_url) : '';
  const groupKey = product ? getProductGroupKey(product) : '';
  const labels = getEntityLabels(product?.adapter_key);

  useTopBar({
    title: product ? getProductBaseName(product.name) : 'Server',
    subtitle: envLabel ? `${envLabel} server` : undefined,
    backTo: groupKey ? `/products/group/${groupKey}` : '/products',
    rightAction: topRightAction,
  });

  const handleSync = async () => {
    if (!slug) return;
    setBusy('sync');
    try {
      const res = await api.post(`/products/${slug}/sync/`);
      const sync = (res.data as { sync?: { tenants_upserted?: number; plans_upserted?: number } }).sync;
      dispatch(
        showSnackbar({
          message: `Synced ${sync?.tenants_upserted ?? 0} companies & ${sync?.plans_upserted ?? 0} plans.`,
          severity: 'success',
        })
      );
      await load();
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Sync failed.'), severity: 'error' }));
    } finally {
      setBusy(null);
    }
  };

  const handleHealth = async () => {
    if (!slug) return;
    setBusy('health');
    try {
      const res = await api.post(`/products/${slug}/health-check/`);
      const healthy = (res.data as { healthy?: boolean }).healthy;
      dispatch(
        showSnackbar({
          message: healthy ? 'Server is healthy.' : 'Server reported an issue.',
          severity: healthy ? 'success' : 'warning',
        })
      );
      await load();
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Health check failed.'), severity: 'error' }));
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async () => {
    if (!slug || !product) return;
    const ok = await confirm({
      title: `Delete ${product.name}?`,
      scope: `${getProductBaseName(product.name)} · ${envLabel}`,
      message:
        'This deletes the server entry and all synced companies, plans, and subscriptions in Webryxon Admin. The remote server itself is not deleted.',
      confirmLabel: 'Delete server',
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/products/${slug}/`);
      dispatch(showSnackbar({ message: 'Server deleted.', severity: 'success' }));
      navigate('/products');
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Could not delete server.'), severity: 'error' }));
    }
  };

  if (loading && !product) return <LoadingView rows={3} />;
  if (error || !product) {
    return <ErrorStateView message={error || 'Server not found.'} onRetry={() => void load()} />;
  }

  return (
    <Stack spacing={2.5}>
      <AppCard>
        <Stack spacing={2}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1.5}>
            <Stack spacing={0.25} sx={{ minWidth: 0 }}>
              <Typography variant="h6" noWrap>
                {envLabel} server
              </Typography>
              <Typography variant="body2" color="text.secondary" noWrap sx={{ fontFamily: 'monospace' }}>
                {hostOf(product.base_url)}
              </Typography>
            </Stack>
            <StatusBadge
              status={product.status !== 'active' ? product.status : product.health_status}
              withDot
            />
          </Stack>

          {!product.has_api_key ? (
            <Alert severity="warning">API key not set — edit server to configure it.</Alert>
          ) : product.health_detail ? (
            <Alert
              severity={
                product.health_status === 'healthy'
                  ? 'success'
                  : product.health_status === 'unhealthy'
                    ? 'error'
                    : 'info'
              }
            >
              {product.health_detail}
            </Alert>
          ) : null}

          {canManage && (
            <Stack direction="row" spacing={1.25}>
              <Button
                variant="contained"
                startIcon={<SyncOutlinedIcon fontSize="small" />}
                disabled={busy !== null}
                onClick={() => void handleSync()}
                sx={{ flex: 1 }}
              >
                {busy === 'sync' ? 'Syncing…' : 'Sync'}
              </Button>
              <Button
                variant="outlined"
                startIcon={<FavoriteOutlinedIcon fontSize="small" />}
                disabled={busy !== null}
                onClick={() => void handleHealth()}
                sx={{ flex: 1 }}
              >
                {busy === 'health' ? 'Checking…' : 'Health'}
              </Button>
            </Stack>
          )}
        </Stack>
      </AppCard>

      <AppCard padding={0}>
        <ListRow title={labels.plural} badge={<Typography variant="subtitle2">{product.tenants_count}</Typography>} />
        <ListRow title="Active subscriptions" badge={<Typography variant="subtitle2">{product.active_subscriptions_count}</Typography>} />
        <ListRow title="Plans" badge={<Typography variant="subtitle2">{product.plans_count}</Typography>} />
        <ListRow
          title="Last synced"
          subtitle={formatRelative(product.last_synced_at)}
          divider={false}
        />
      </AppCard>

      {plans.length > 0 && (
        <Stack spacing={1}>
          <Typography variant="subtitle1">Plans</Typography>
          <AppCard padding={0}>
            {plans.map((plan, idx) => (
              <ListRow
                key={plan.id}
                title={plan.name}
                subtitle={`${formatCurrency(plan.monthly_price, plan.currency)}/mo · ${plan.tenants_count} companies`}
                badge={<StatusBadge status={plan.status} />}
                showChevron
                divider={idx < plans.length - 1}
                onClick={() => navigate(`/plans/${plan.id}`)}
              />
            ))}
          </AppCard>
        </Stack>
      )}

      {tenants.length > 0 && (
        <Stack spacing={1}>
          <Typography variant="subtitle1">Recent {labels.pluralLower}</Typography>
          <AppCard padding={0}>
            {tenants.map((tenant, idx) => (
              <ListRow
                key={tenant.id}
                title={tenant.name}
                subtitle={`${tenant.owner_email || '—'} · ${formatDate(tenant.external_created_at || tenant.created_at)}`}
                badge={tenant.subscription ? <StatusBadge status={tenant.subscription.status} /> : undefined}
                showChevron
                divider={idx < tenants.length - 1}
                onClick={() => navigate(`/users/${tenant.id}`)}
              />
            ))}
          </AppCard>
        </Stack>
      )}

      {canEdit && (
        <Stack direction="row" spacing={1.5}>
          <Button
            variant="outlined"
            startIcon={<EditOutlinedIcon fontSize="small" />}
            onClick={() => setEditOpen(true)}
            sx={{ flex: 1 }}
          >
            Edit server
          </Button>
          <Button
            variant="outlined"
            color="error"
            startIcon={<DeleteOutlineOutlinedIcon fontSize="small" />}
            onClick={() => void handleDelete()}
            sx={{ flex: 1 }}
          >
            Delete server
          </Button>
        </Stack>
      )}

      <ServerFormSheet
        open={editOpen}
        onClose={() => setEditOpen(false)}
        server={product}
        onSaved={() => void load()}
      />
    </Stack>
  );
}
