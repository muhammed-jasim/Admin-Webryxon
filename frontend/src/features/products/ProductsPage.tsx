import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  MenuItem,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import FavoriteOutlinedIcon from '@mui/icons-material/FavoriteOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PeopleOutlinedIcon from '@mui/icons-material/PeopleOutlined';
import SubscriptionsOutlinedIcon from '@mui/icons-material/SubscriptionsOutlined';
import SyncOutlinedIcon from '@mui/icons-material/SyncOutlined';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import api, { extractErrorMessage } from '../../services/api';
import { showSnackbar } from '../../app/uiSlice';
import { isSuperAdmin } from '../auth/authSlice';
import PageHeader from '../../components/common/PageHeader';
import StatusChip from '../../components/common/StatusChip';
import { EmptyStateView, ErrorStateView, LoadingView } from '../../components/common/StateViews';
import { formatRelative } from '../../utils/format';
import type { Paginated, Product } from '../../types/api';

function slugify(value: string): string {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
}

export default function ProductsPage() {
  const theme = useTheme();
  const fullScreenDialog = useMediaQuery(theme.breakpoints.down('sm'));
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const user = useSelector((state: RootState) => state.auth.user);
  const canManage = user?.role === 'super_admin' || user?.role === 'admin';
  const canCreate = isSuperAdmin(user);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Create form
  const [formName, setFormName] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formSlugTouched, setFormSlugTouched] = useState(false);
  const [formDescription, setFormDescription] = useState('');
  const [formBaseUrl, setFormBaseUrl] = useState('');
  const [formApiKey, setFormApiKey] = useState('');
  const [formStatus, setFormStatus] = useState<'active' | 'inactive' | 'maintenance'>('active');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<Paginated<Product>>('/products/', { params: { page_size: 100 } });
      setProducts(res.data.results ?? []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load products.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (slug: string, action: 'sync' | 'health-check') => {
    setBusySlug(slug);
    try {
      const res = await api.post(`/products/${slug}/${action}/`);
      if (action === 'sync') {
        const sync = (res.data as { sync?: { tenants_upserted?: number; plans_upserted?: number } }).sync;
        dispatch(showSnackbar({
          message: `Sync complete — ${sync?.tenants_upserted ?? 0} tenant(s), ${sync?.plans_upserted ?? 0} plan(s) updated.`,
          severity: 'success',
        }));
      } else {
        const healthy = (res.data as { healthy?: boolean }).healthy;
        dispatch(showSnackbar({
          message: healthy ? `${slug} health check passed.` : `${slug} health check reported a problem — see product details.`,
          severity: healthy ? 'success' : 'warning',
        }));
      }
      await load();
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, `${action === 'sync' ? 'Sync' : 'Health check'} failed.`), severity: 'error' }));
    } finally {
      setBusySlug(null);
    }
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    setCreateError(null);
    if (!formName.trim()) return setCreateError('Name is required.');
    if (!formSlug.trim()) return setCreateError('Slug is required.');
    setCreating(true);
    try {
      const res = await api.post<Product>('/products/', {
        name: formName.trim(),
        slug: formSlug.trim(),
        description: formDescription.trim(),
        base_url: formBaseUrl.trim(),
        api_key: formApiKey.trim() || undefined,
        status: formStatus,
        adapter_key: 'erp',
      });
      dispatch(showSnackbar({ message: `Product ${res.data.slug} created.`, severity: 'success' }));
      setCreateOpen(false);
      setFormName(''); setFormSlug(''); setFormSlugTouched(false); setFormDescription('');
      setFormBaseUrl(''); setFormApiKey(''); setFormStatus('active');
      await load();
      navigate(`/products/${res.data.slug}`);
    } catch (err) {
      setCreateError(extractErrorMessage(err, 'Could not create product.'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Stack spacing={2.5}>
      <PageHeader
        title="Products"
        subtitle="Every Webryxon product, its connection, health and sync state. ERP is integrated first."
        actions={
          <>
            <Button variant="outlined" startIcon={<SyncOutlinedIcon fontSize="small" />} onClick={() => void load()} disabled={loading}>
              Refresh
            </Button>
            {canCreate && (
              <Button variant="contained" startIcon={<AddOutlinedIcon fontSize="small" />} onClick={() => setCreateOpen(true)}>
                Add product
              </Button>
            )}
          </>
        }
      />

      {loading && products.length === 0 ? (
        <LoadingView rows={3} />
      ) : error && products.length === 0 ? (
        <ErrorStateView message={error} onRetry={() => void load()} />
      ) : products.length === 0 ? (
        <EmptyStateView
          title="No products registered"
          description="Seed the ERP product with `python manage.py seed_erp_product`, or add it here as a Super Admin."
          action={canCreate ? <Button variant="contained" onClick={() => setCreateOpen(true)}>Add Webryxon ERP</Button> : undefined}
        />
      ) : (
        <Grid container spacing={2}>
          {products.map((product) => (
            <Grid item xs={12} lg={6} key={product.id}>
              <Card sx={{ height: '100%' }}>
                <CardContent>
                  <Stack spacing={2}>
                    <Stack direction="row" spacing={1.5} alignItems="flex-start">
                      <Box
                        sx={{
                          width: 46,
                          height: 46,
                          borderRadius: 3,
                          bgcolor: 'action.hover',
                          border: '1px solid',
                          borderColor: 'divider',
                          color: 'primary.main',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <StorefrontOutlinedIcon />
                      </Box>
                      <Stack spacing={0.75} sx={{ flex: 1, minWidth: 0 }}>
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                          <Typography variant="h6" noWrap sx={{ minWidth: 0 }}>
                            {product.name}
                          </Typography>
                          <Chip label={product.slug} size="small" variant="outlined" sx={{ fontFamily: 'monospace' }} />
                        </Stack>
                        {product.description && (
                          <Typography variant="body2" color="text.secondary" sx={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                            {product.description}
                          </Typography>
                        )}
                        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                          <StatusChip status={product.status} />
                          <StatusChip status={product.health_status} label={product.health_status === 'healthy' ? 'Healthy' : product.health_status} />
                          {!product.has_api_key && <Chip label="API key missing" color="warning" size="small" variant="outlined" />}
                        </Stack>
                      </Stack>
                    </Stack>

                    <Stack spacing={0.75}>
                      <DetailRow label="API base URL" value={product.base_url || 'Not configured'} mono />
                      <DetailRow
                        label="API key"
                        value={product.has_api_key ? product.api_key_masked : 'Not set'}
                        mono
                      />
                      <DetailRow label="Adapter" value={product.adapter_key} mono />
                      <DetailRow label="Last synced" value={product.last_synced_at ? `${formatRelative(product.last_synced_at)} · ${new Date(product.last_synced_at).toLocaleString('en-IN')}` : 'Never'} />
                    </Stack>

                    <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                      <CountHint icon={<PeopleOutlinedIcon fontSize="small" />} label="Tenants" value={product.tenants_count} />
                      <CountHint icon={<SubscriptionsOutlinedIcon fontSize="small" />} label="Active subs" value={product.active_subscriptions_count} />
                      <CountHint icon={<LockOutlinedIcon fontSize="small" />} label="Plans" value={product.plans_count} />
                    </Stack>

                    {Object.keys(product.feature_flags ?? {}).length > 0 && (
                      <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                        {Object.entries(product.feature_flags).slice(0, 5).map(([key, enabled]) => (
                          <Chip key={key} label={key} size="small" color={enabled ? 'primary' : 'default'} variant={enabled ? 'filled' : 'outlined'} />
                        ))}
                      </Stack>
                    )}

                    {/* Full-width stacked actions on phones (was: 2 buttons on
                        row 1, "Health check" orphaned alone on row 2). */}
                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} flexWrap="wrap" useFlexGap>
                      <Button variant="contained" size="small" onClick={() => navigate(`/products/${product.slug}`)} sx={{ width: { xs: '100%', sm: 'auto' } }}>
                        View details
                      </Button>
                      {canManage && (
                        <>
                          <Button
                            variant="outlined"
                            size="small"
                            startIcon={busySlug === product.slug ? <CircularProgress size={14} /> : <SyncOutlinedIcon fontSize="small" />}
                            disabled={busySlug === product.slug}
                            onClick={() => void runAction(product.slug, 'sync')}
                            sx={{ width: { xs: '100%', sm: 'auto' } }}
                          >
                            Sync now
                          </Button>
                          <Button
                            variant="outlined"
                            size="small"
                            startIcon={<FavoriteOutlinedIcon fontSize="small" />}
                            disabled={busySlug === product.slug}
                            onClick={() => void runAction(product.slug, 'health-check')}
                            sx={{ width: { xs: '100%', sm: 'auto' } }}
                          >
                            Health check
                          </Button>
                        </>
                      )}
                    </Stack>
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} maxWidth="sm" fullWidth fullScreen={fullScreenDialog}>
        <form onSubmit={handleCreate} noValidate>
          <DialogTitle>Add product</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              {createError && <Alert severity="error">{createError}</Alert>}
              <TextField label="Name" value={formName} onChange={(e) => { setFormName(e.target.value); if (!formSlugTouched) setFormSlug(slugify(e.target.value)); }} required autoFocus />
              <TextField label="Slug (URL key)" value={formSlug} onChange={(e) => { setFormSlugTouched(true); setFormSlug(e.target.value); }} required helperText="Lowercase letters, numbers and dashes. Used in the top-bar switcher." />
              <TextField label="Description" value={formDescription} onChange={(e) => setFormDescription(e.target.value)} multiline rows={2} />
              <TextField label="API base URL" value={formBaseUrl} onChange={(e) => setFormBaseUrl(e.target.value)} placeholder="https://webryxon-erp.onrender.com/api/platform/v1" helperText="Platform API root for this product." />
              <TextField label="API key (optional now)" type="password" value={formApiKey} onChange={(e) => setFormApiKey(e.target.value)} helperText="Stored encrypted. You can also paste it later from the product's Settings tab." />
              <TextField select label="Status" value={formStatus} onChange={(e) => setFormStatus(e.target.value as typeof formStatus)}>
                <MenuItem value="active">Active</MenuItem>
                <MenuItem value="maintenance">Maintenance</MenuItem>
                <MenuItem value="inactive">Inactive</MenuItem>
              </TextField>
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={creating}>
              {creating ? 'Creating…' : 'Create product'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </Stack>
  );
}

function DetailRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <Stack direction={{ xs: mono ? 'column' : 'row', sm: 'row' }} spacing={{ xs: mono ? 0.15 : 1.5, sm: 1.5 }}>
      <Typography variant="body2" color="text.secondary" sx={{ minWidth: { xs: mono ? 0 : 104, sm: 104 }, flexShrink: 0 }}>
        {label}
      </Typography>
      <Typography
        variant="body2"
        sx={{ fontWeight: 500, minWidth: 0, overflowWrap: 'anywhere', fontFamily: mono ? 'monospace' : undefined, fontSize: mono ? '0.8125rem' : undefined }}
      >
        {value}
      </Typography>
    </Stack>
  );
}

function CountHint({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <Stack direction="row" spacing={0.75} alignItems="center">
      <Box sx={{ color: 'primary.main', display: 'flex' }}>{icon}</Box>
      <Typography variant="body2" fontWeight={600}>{value}</Typography>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
    </Stack>
  );
}
