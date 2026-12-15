import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  Grid,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import ArrowBackOutlinedIcon from '@mui/icons-material/ArrowBackOutlined';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import FavoriteOutlinedIcon from '@mui/icons-material/FavoriteOutlined';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import DeleteOutlineOutlinedIcon from '@mui/icons-material/DeleteOutlineOutlined';
import KeyOutlinedIcon from '@mui/icons-material/KeyOutlined';
import SyncOutlinedIcon from '@mui/icons-material/SyncOutlined';
import { useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import api, { extractErrorMessage } from '../../services/api';
import { showSnackbar } from '../../app/uiSlice';
import { isSuperAdmin } from '../auth/authSlice';
import PageHeader from '../../components/common/PageHeader';
import StatusChip from '../../components/common/StatusChip';
import { useConfirm } from '../../components/common/ConfirmDialog';
import { EmptyStateView, ErrorStateView, LoadingView } from '../../components/common/StateViews';
import { formatCurrency, formatDate, formatDateTime, formatRelative } from '../../utils/format';
import type { Paginated, Plan, Product, Tenant } from '../../types/api';

const KNOWN_FLAGS = [
  { key: 'platform_api', label: 'Platform API' },
  { key: 'manual_plan_requests', label: 'Manual plan requests' },
  { key: 'sync_enabled', label: 'Mirror sync enabled' },
];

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
  const [tab, setTab] = useState(0);
  const [busy, setBusy] = useState<'sync' | 'health' | null>(null);

  // Settings form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<Product['status']>('active');
  const [baseUrl, setBaseUrl] = useState('');
  const [sortOrder, setSortOrder] = useState(0);
  const [newApiKey, setNewApiKey] = useState('');
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    try {
      const [productRes, plansRes, tenantsRes] = await Promise.all([
        api.get<Product>(`/products/${slug}/`),
        api.get<Paginated<Plan>>('/plans/', { params: { product: slug, page_size: 100 } }),
        api.get<Paginated<Tenant>>('/tenants/', { params: { product: slug, page_size: 5, ordering: '-external_created_at' } }),
      ]);
      const loaded = productRes.data;
      setProduct(loaded);
      setPlans(plansRes.data.results ?? []);
      setTenants(tenantsRes.data.results ?? []);
      setName(loaded.name);
      setDescription(loaded.description || '');
      setStatus(loaded.status);
      setBaseUrl(loaded.base_url || '');
      setSortOrder(loaded.sort_order);
      setFlags(loaded.feature_flags ?? {});
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load product.'));
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSync = async () => {
    if (!slug) return;
    setBusy('sync');
    try {
      const res = await api.post(`/products/${slug}/sync/`);
      const sync = (res.data as { sync?: { tenants_upserted?: number; plans_upserted?: number } }).sync;
      dispatch(showSnackbar({
        message: `Sync complete — ${sync?.tenants_upserted ?? 0} tenant(s), ${sync?.plans_upserted ?? 0} plan(s) updated.`,
        severity: 'success',
      }));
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
      dispatch(showSnackbar({
        message: healthy ? 'Health check passed.' : 'Health check reported a problem — see details below.',
        severity: healthy ? 'success' : 'warning',
      }));
      await load();
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Health check failed.'), severity: 'error' }));
    } finally {
      setBusy(null);
    }
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!slug) return;
    setFormError(null);
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        description: description.trim(),
        status,
        base_url: baseUrl.trim(),
        sort_order: sortOrder,
        feature_flags: flags,
      };
      if (newApiKey.trim()) payload.api_key = newApiKey.trim();
      await api.patch(`/products/${slug}/`, payload);
      setNewApiKey('');
      dispatch(showSnackbar({ message: 'Product updated.' + (newApiKey.trim() ? '' : ''), severity: 'success' }));
      await load();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Could not update product.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!slug || !product) return;
    const ok = await confirm({
      title: `Delete ${product.name}?`,
      message: 'This deletes the registry entry and all mirrored tenants, plans and subscriptions in the Admin Panel. The product itself (ERP) is not deleted. This cannot be undone.',
      confirmLabel: 'Delete product',
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/products/${slug}/`);
      dispatch(showSnackbar({ message: 'Product deleted.', severity: 'success' }));
      navigate('/products');
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Could not delete product.'), severity: 'error' }));
    }
  };

  if (loading && !product) {
    return (
      <Stack spacing={2.5}>
        <PageHeader title="Product" />
        <LoadingView rows={3} />
      </Stack>
    );
  }
  if (error || !product) {
    return (
      <Stack spacing={2.5}>
        <PageHeader title="Product" actions={<Button startIcon={<ArrowBackOutlinedIcon fontSize="small" />} onClick={() => navigate('/products')}>All products</Button>} />
        <ErrorStateView message={error || 'Product not found.'} onRetry={() => void load()} />
      </Stack>
    );
  }

  const flagEntries = Object.entries(product.feature_flags ?? {});
  const knownFlagKeys = KNOWN_FLAGS.map((f) => f.key);
  const extraFlags = flagEntries.filter(([key]) => !knownFlagKeys.includes(key));

  return (
    <Stack spacing={2.5}>
      <PageHeader
        title={product.name}
        subtitle={`${product.slug} · ${product.adapter_key} adapter`}
        actions={
          <>
            <Button variant="outlined" startIcon={<ArrowBackOutlinedIcon fontSize="small" />} onClick={() => navigate('/products')}>
              All products
            </Button>
            {canManage && (
              <>
                <Button
                  variant="outlined"
                  startIcon={busy === 'health' ? <CircularProgress size={14} /> : <FavoriteOutlinedIcon fontSize="small" />}
                  onClick={() => void handleHealth()}
                  disabled={busy !== null}
                >
                  Health check
                </Button>
                <Button
                  variant="contained"
                  startIcon={busy === 'sync' ? <CircularProgress size={14} /> : <SyncOutlinedIcon fontSize="small" />}
                  onClick={() => void handleSync()}
                  disabled={busy !== null}
                >
                  Sync now
                </Button>
              </>
            )}
          </>
        }
      />

      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        <StatusChip status={product.status} />
        <StatusChip status={product.health_status} label={product.health_status === 'healthy' ? 'Healthy' : product.health_status} />
        <Chip label={`${product.tenants_count} tenants`} variant="outlined" />
        <Chip label={`${product.plans_count} plans`} variant="outlined" />
        {!product.has_api_key && <Chip label="API key missing — sync unavailable" color="warning" variant="outlined" />}
      </Stack>

      {!product.has_api_key ? (
        <Alert severity="warning">
          No API key configured yet. {canEdit ? 'Paste the ERP PLATFORM_ADMIN_API_KEY in the Settings tab — sync and tenant actions need it.' : 'Ask a Super Admin to set the API key in Settings.'}
        </Alert>
      ) : product.health_detail ? (
        <Alert severity={product.health_status === 'healthy' ? 'success' : product.health_status === 'unhealthy' ? 'error' : 'info'}>
          {product.health_detail}
        </Alert>
      ) : null}

      <Tabs value={tab} onChange={(_, value: number) => setTab(value)} variant="scrollable" scrollButtons="auto">
        <Tab label="Overview" />
        <Tab label={`Plans (${plans.length})`} />
        <Tab label={`Tenants (${product.tenants_count})`} />
        <Tab label="Settings" />
      </Tabs>

      {tab === 0 && (
        <Grid container spacing={2}>
          <Grid item xs={12} lg={7}>
            <Card>
              <CardContent>
                <Stack spacing={2}>
                  <Typography variant="subtitle1">Product details</Typography>
                  {product.description && (
                    <Typography variant="body2" color="text.secondary">{product.description}</Typography>
                  )}
                  <Divider />
                  <Stack spacing={1}>
                    <Row label="Name" value={product.name} />
                    <Row label="Slug" value={product.slug} mono />
                    <Row label="Status" value={product.status} />
                    <Row label="Adapter" value={product.adapter_key} mono />
                    <Row label="API base URL" value={product.base_url || 'Not configured'} mono />
                    <Row label="API key" value={product.has_api_key ? product.api_key_masked : 'Not set'} mono />
                    <Row label="Health" value={`${product.health_status}${product.last_health_check_at ? ` · checked ${formatRelative(product.last_health_check_at)}` : ''}`} />
                    <Row label="Last synced" value={product.last_synced_at ? `${formatDateTime(product.last_synced_at)} (${formatRelative(product.last_synced_at)})` : 'Never'} />
                    <Row label="Created" value={formatDateTime(product.created_at)} />
                    <Row label="Updated" value={formatDateTime(product.updated_at)} />
                  </Stack>
                  <Divider />
                  <Typography variant="subtitle2">Feature flags</Typography>
                  {flagEntries.length === 0 ? (
                    <Typography variant="body2" color="text.secondary">No flags configured.</Typography>
                  ) : (
                    <Stack spacing={0.75}>
                      {flagEntries.map(([key, enabled]) => (
                        <Stack key={key} direction="row" spacing={1} alignItems="center">
                          {enabled ? <CheckCircleOutlinedIcon fontSize="small" color="success" /> : <CancelOutlinedIcon fontSize="small" color="disabled" />}
                          <Typography variant="body2" sx={{ fontFamily: 'monospace', fontSize: '0.8125rem' }}>{key}</Typography>
                          <Chip label={enabled ? 'On' : 'Off'} size="small" color={enabled ? 'success' : 'default'} variant="outlined" />
                        </Stack>
                      ))}
                    </Stack>
                  )}
                </Stack>
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} lg={5}>
            <Card>
              <CardContent>
                <Stack spacing={1.5}>
                  <Typography variant="subtitle1">Sync summary</Typography>
                  <Row label="Tenants mirrored" value={String(product.tenants_count)} />
                  <Row label="Active subscriptions" value={String(product.active_subscriptions_count)} />
                  <Row label="Plans mirrored" value={String(product.plans_count)} />
                  <Divider />
                  <Typography variant="body2" color="text.secondary">
                    Sync pulls plans, tenants and subscriptions from the product API into the Admin mirrors.
                    Panel actions (suspend, change plan…) write through to the product first, then refresh
                    the mirror from its response.
                  </Typography>
                  {canManage && (
                    <Button variant="contained" startIcon={<SyncOutlinedIcon fontSize="small" />} onClick={() => void handleSync()} disabled={busy !== null}>
                      Sync now
                    </Button>
                  )}
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}

      {tab === 1 && (
        plans.length === 0 ? (
          <EmptyStateView title="No plans synced yet" description="Run Sync now to mirror this product's plans (for ERP: Starter, Business, Pro)." />
        ) : (
          <Grid container spacing={2}>
            {plans.map((plan) => (
              <Grid item xs={12} md={6} lg={4} key={plan.id}>
                <Card sx={{ height: '100%' }}>
                  <CardContent>
                    <Stack spacing={1.25}>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                        <Typography variant="subtitle1">{plan.name}</Typography>
                        <Chip label={plan.code} size="small" variant="outlined" sx={{ fontFamily: 'monospace' }} />
                        <StatusChip status={plan.status} />
                      </Stack>
                      {plan.tagline && <Typography variant="body2" color="text.secondary">{plan.tagline}</Typography>}
                      <Stack spacing={0.5}>
                        <Row label="Monthly" value={formatCurrency(plan.monthly_price, plan.currency)} />
                        <Row label="Yearly" value={formatCurrency(plan.yearly_price, plan.currency)} />
                        <Row label="Trial" value={`${plan.trial_days} days`} />
                        <Row label="Max users" value={plan.limits?.max_users === null || plan.limits?.max_users === undefined ? 'Unlimited' : String(plan.limits.max_users)} />
                        <Row label="Features on" value={`${plan.feature_rows.filter((f) => f.is_enabled).length} / ${plan.feature_rows.length}`} />
                        <Row label="Tenants" value={String(plan.tenants_count)} />
                      </Stack>
                      {plan.feature_rows.length > 0 && (
                        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                          {plan.feature_rows.filter((f) => f.is_enabled).slice(0, 4).map((f) => (
                            <Chip key={f.id} label={f.display_label || f.feature_key} size="small" color="primary" variant="outlined" />
                          ))}
                          {plan.feature_rows.filter((f) => f.is_enabled).length > 4 && (
                            <Chip label={`+${plan.feature_rows.filter((f) => f.is_enabled).length - 4} more`} size="small" variant="outlined" />
                          )}
                        </Stack>
                      )}
                    </Stack>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        )
      )}

      {tab === 2 && (
        tenants.length === 0 ? (
          <EmptyStateView title="No tenants synced yet" description="Run Sync now, then companies from this product will list here and under Users." />
        ) : (
          <Card>
            <CardContent>
              <List disablePadding>
                {tenants.map((tenant) => (
                  <ListItemButton key={tenant.id} divider onClick={() => navigate(`/users/${tenant.id}`)} sx={{ borderRadius: 2 }}>
                    <ListItemText
                      primary={tenant.name}
                      secondary={`${tenant.owner_email || '—'} · signed up ${formatDate(tenant.external_created_at || tenant.created_at)}`}
                      primaryTypographyProps={{ fontWeight: 600 }}
                    />
                    {tenant.subscription && <StatusChip status={tenant.subscription.status} />}
                  </ListItemButton>
                ))}
              </List>
              <Button size="small" sx={{ mt: 1 }} onClick={() => navigate('/users')}>
                Open in Users
              </Button>
            </CardContent>
          </Card>
        )
      )}

      {tab === 3 && (
        <Card>
          <CardContent>
            <form onSubmit={handleSave} noValidate>
              <Stack spacing={2.5} sx={{ maxWidth: 720 }}>
                <Typography variant="subtitle1">Product settings</Typography>
                {formError && <Alert severity="error">{formError}</Alert>}
                {!canEdit && (
                  <Alert severity="info">Only Super Admins can edit product settings and API keys. You are viewing read-only.</Alert>
                )}
                <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} disabled={!canEdit} required />
                <TextField label="Slug" value={product.slug} disabled helperText="Slug is fixed after creation (it keys URLs and syncs)." />
                <TextField label="Description" value={description} onChange={(e) => setDescription(e.target.value)} disabled={!canEdit} multiline rows={3} />
                <TextField label="API base URL" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} disabled={!canEdit} helperText="Platform API root, e.g. https://webryxon-erp.onrender.com/api/platform/v1" />
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField select label="Status" value={status} onChange={(e) => setStatus(e.target.value as Product['status'])} disabled={!canEdit} sx={{ flex: 1 }}>
                    <MenuItem value="active">Active</MenuItem>
                    <MenuItem value="maintenance">Maintenance</MenuItem>
                    <MenuItem value="inactive">Inactive</MenuItem>
                  </TextField>
                  <TextField label="Sort order" type="number" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value))} disabled={!canEdit} sx={{ flex: 1 }} inputProps={{ min: 0 }} />
                </Stack>

                <Divider />
                <Stack spacing={1}>
                  <Typography variant="subtitle2">API key</Typography>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <KeyOutlinedIcon fontSize="small" color="primary" />
                    <Typography variant="body2">
                      Current: {product.has_api_key ? <Box component="span" sx={{ fontFamily: 'monospace' }}>{product.api_key_masked}</Box> : 'not set'}
                    </Typography>
                  </Stack>
                  <TextField
                    label="New API key (leave blank to keep current)"
                    type="password"
                    value={newApiKey}
                    onChange={(e) => setNewApiKey(e.target.value)}
                    disabled={!canEdit}
                    helperText="For ERP: the PLATFORM_ADMIN_API_KEY value from the ERP service env. Stored encrypted, never shown again."
                  />
                </Stack>

                <Divider />
                <Stack spacing={0.5}>
                  <Typography variant="subtitle2">Feature flags</Typography>
                  {KNOWN_FLAGS.map((flag) => (
                    <FormControlLabel
                      key={flag.key}
                      control={<Switch checked={Boolean(flags[flag.key])} onChange={(e) => setFlags((prev) => ({ ...prev, [flag.key]: e.target.checked }))} disabled={!canEdit} />}
                      label={<Typography variant="body2">{flag.label} <Box component="span" sx={{ fontFamily: 'monospace', color: 'text.secondary', fontSize: '0.75rem' }}>({flag.key})</Box></Typography>}
                    />
                  ))}
                  {extraFlags.map(([key, enabled]) => (
                    <FormControlLabel
                      key={key}
                      control={<Switch checked={enabled} onChange={(e) => setFlags((prev) => ({ ...prev, [key]: e.target.checked }))} disabled={!canEdit} />}
                      label={<Typography variant="body2" sx={{ fontFamily: 'monospace', fontSize: '0.8125rem' }}>{key}</Typography>}
                    />
                  ))}
                </Stack>

                {canEdit && (
                  <Box>
                    <Button type="submit" variant="contained" disabled={saving}>
                      {saving ? 'Saving…' : 'Save changes'}
                    </Button>
                  </Box>
                )}

                {canEdit && (
                  <>
                    <Divider />
                    <Stack spacing={1}>
                      <Typography variant="subtitle2" color="error.main">Danger zone</Typography>
                      <Box>
                        <Button variant="outlined" color="error" startIcon={<DeleteOutlineOutlinedIcon fontSize="small" />} onClick={() => void handleDelete()}>
                          Delete product &amp; mirrors
                        </Button>
                      </Box>
                    </Stack>
                  </>
                )}
              </Stack>
            </form>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <Stack direction={{ xs: mono ? 'column' : 'row', sm: 'row' }} spacing={{ xs: mono ? 0.15 : 1.5, sm: 1.5 }}>
      <Typography variant="body2" color="text.secondary" sx={{ minWidth: { xs: mono ? 0 : 104, sm: 150 }, flexShrink: 0 }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 500, minWidth: 0, overflowWrap: 'anywhere', fontFamily: mono ? 'monospace' : undefined, fontSize: mono ? '0.8125rem' : undefined }}>
        {value}
      </Typography>
    </Stack>
  );
}
