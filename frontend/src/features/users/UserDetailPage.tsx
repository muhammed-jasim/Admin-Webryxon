import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import ArrowBackOutlinedIcon from '@mui/icons-material/ArrowBackOutlined';
import BusinessOutlinedIcon from '@mui/icons-material/BusinessOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import PeopleOutlinedIcon from '@mui/icons-material/PeopleOutlined';
import PersonAddOutlinedIcon from '@mui/icons-material/PersonAddOutlined';
import { useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import api, { extractErrorMessage } from '../../services/api';
import { showSnackbar } from '../../app/uiSlice';
import { useConfirm } from '../../components/common/ConfirmDialog';
import PageHeader from '../../components/common/PageHeader';
import StatusChip from '../../components/common/StatusChip';
import { ErrorStateView, LoadingView } from '../../components/common/StateViews';
import { formatDate, formatDateTime, prettyStatus } from '../../utils/format';
import type { Paginated, Plan, TenantDetail } from '../../types/api';

export default function UserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const user = useSelector((state: RootState) => state.auth.user);
  const canManage = user?.role === 'super_admin' || user?.role === 'admin';

  const [tenant, setTenant] = useState<TenantDetail | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [selectedPlan, setSelectedPlan] = useState('');
  const [planStatus, setPlanStatus] = useState('active');
  const [extendDays, setExtendDays] = useState('7');
  const [renewalDate, setRenewalDate] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<TenantDetail>(`/tenants/${id}/`);
      setTenant(res.data);
      if (res.data.subscription?.plan_code) setSelectedPlan(res.data.subscription.plan_code);
      if (res.data.subscription?.renewal_date) setRenewalDate(res.data.subscription.renewal_date);
      try {
        const plansRes = await api.get<Paginated<Plan>>('/plans/', {
          params: { product: res.data.product_slug, page_size: 100 },
        });
        setPlans(plansRes.data.results ?? []);
      } catch {
        setPlans([]);
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load this company.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (path: string, payload: Record<string, unknown>, successMessage: string) => {
    setBusy(true);
    setActionError(null);
    try {
      await api.post(path, payload);
      dispatch(showSnackbar({ message: successMessage, severity: 'success' }));
      await load();
      return true;
    } catch (err) {
      const message = extractErrorMessage(err, 'Action failed.');
      setActionError(message);
      dispatch(showSnackbar({ message, severity: 'error' }));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSuspend = async () => {
    if (!tenant) return;
    const ok = await confirm({
      title: `Suspend ${tenant.name}?`,
      message: 'This suspends the account in the product (ERP) immediately. Existing data stays readable in the product; writes are blocked until reactivated.',
      confirmLabel: 'Suspend account',
      destructive: true,
    });
    if (!ok) return;
    await runAction(`/tenants/${tenant.id}/suspend/`, {}, 'Account suspended.');
  };

  const handleReactivate = async () => {
    if (!tenant) return;
    await runAction(`/tenants/${tenant.id}/reactivate/`, {}, 'Account reactivated.');
  };

  const handleChangePlan = async (event: FormEvent) => {
    event.preventDefault();
    if (!tenant || !selectedPlan) return;
    await runAction(
      `/tenants/${tenant.id}/change-plan/`,
      { plan_code: selectedPlan, status: planStatus },
      'Plan updated.'
    );
  };

  const handleExtend = async (event: FormEvent) => {
    event.preventDefault();
    if (!tenant) return;
    const days = Number(extendDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      setActionError('Trial extension must be between 1 and 365 days.');
      return;
    }
    await runAction(`/tenants/${tenant.id}/extend-trial/`, { days }, `Trial extended by ${days} day(s).`);
  };

  const handleRenewal = async (event: FormEvent) => {
    event.preventDefault();
    if (!tenant) return;
    await runAction(`/tenants/${tenant.id}/set-renewal/`, { renewal_date: renewalDate || null }, 'Renewal date updated.');
  };

  if (loading && !tenant) {
    return (
      <Stack spacing={2.5}>
        <PageHeader title="Company" />
        <LoadingView rows={3} />
      </Stack>
    );
  }
  if (error || !tenant) {
    return (
      <Stack spacing={2.5}>
        <PageHeader title="Company" actions={<Button startIcon={<ArrowBackOutlinedIcon fontSize="small" />} onClick={() => navigate('/users')}>All users</Button>} />
        <ErrorStateView message={error || 'Company not found.'} onRetry={() => void load()} />
      </Stack>
    );
  }

  const sub = tenant.subscription;
  const usage = tenant.usage_summary ?? {};
  const suspended = sub?.status === 'suspended';

  return (
    <Stack spacing={2.5}>
      <PageHeader
        title={tenant.name}
        subtitle={`${tenant.product_name} · external #${tenant.external_id} · signed up ${formatDate(tenant.external_created_at || tenant.created_at)}`}
        actions={
          <Button variant="outlined" startIcon={<ArrowBackOutlinedIcon fontSize="small" />} onClick={() => navigate('/users')}>
            All users
          </Button>
        }
      />

      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        {sub && <StatusChip status={sub.status} />}
        <Chip label={tenant.is_onboarded ? 'Onboarded' : 'Not onboarded'} color={tenant.is_onboarded ? 'success' : 'warning'} variant="outlined" />
        <Chip label={sub?.plan?.name || sub?.plan_code || 'No plan'} color="primary" variant="outlined" />
        <Chip label={tenant.product_name} variant="outlined" />
      </Stack>

      {actionError && (
        <Alert severity="error" onClose={() => setActionError(null)}>
          {actionError}
        </Alert>
      )}

      <Grid container spacing={2}>
        <Grid item xs={12} lg={4}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack spacing={1.75}>
                <Typography variant="subtitle1">Owner &amp; company</Typography>
                <Row label="Company" value={tenant.name} />
                <Row label="Owner" value={tenant.owner_name || '—'} />
                <Row label="Owner email" value={tenant.owner_email || '—'} />
                <Row label="Owner phone" value={tenant.owner_phone || '—'} />
                <Divider />
                <Row label="Industry" value={tenant.industry_profile || tenant.industry_profile_code || '—'} />
                <Row label="Subtype" value={tenant.industry_subtype || '—'} />
                <Row label="Onboarded" value={tenant.is_onboarded ? 'Yes' : 'No'} />
                <Row label="Account active" value={tenant.is_active ? 'Yes' : 'No'} />
                <Row label="Signed up" value={formatDateTime(tenant.external_created_at || tenant.created_at)} />
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} lg={4}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack spacing={1.75}>
                <Typography variant="subtitle1">Subscription</Typography>
                {sub ? (
                  <>
                    <Row label="Status" value={prettyStatus(sub.status)} />
                    <Row label="Plan" value={sub.plan?.name || sub.plan_code || '—'} />
                    <Row label="Trial start" value={formatDate(sub.trial_start)} />
                    <Row label="Trial end" value={formatDate(sub.trial_end)} />
                    <Row label="Plan start" value={formatDate(sub.plan_start)} />
                    <Row label="Renewal date" value={formatDate(sub.renewal_date)} />
                    {sub.notes && <Row label="Notes" value={sub.notes} />}
                  </>
                ) : (
                  <Typography variant="body2" color="text.secondary">No subscription mirrored yet — run a product sync.</Typography>
                )}
                <Divider />
                <Typography variant="subtitle2">Usage</Typography>
                <Stack spacing={1}>
                  <UsageRow icon={<PeopleOutlinedIcon fontSize="small" />} label="Users (incl. pending invites)" value={usage.users_used ?? 0} />
                  <UsageRow icon={<PersonAddOutlinedIcon fontSize="small" />} label="Active users" value={usage.active_users ?? 0} />
                  <UsageRow icon={<Inventory2OutlinedIcon fontSize="small" />} label="Products / items" value={usage.products_used ?? 0} />
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} lg={4}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack spacing={1.75}>
                <Typography variant="subtitle1">Payments</Typography>
                <Typography variant="body2" color="text.secondary">
                  The manual payment ledger (record payment, refunds, invoices) arrives in the Payments step.
                  Subscription changes made here already write through to the product.
                </Typography>
                <Divider />
                <Typography variant="subtitle2">Plan history &amp; actions</Typography>
                {tenant.recent_activity && tenant.recent_activity.length > 0 ? (
                  <List disablePadding dense>
                    {tenant.recent_activity.slice(0, 6).map((entry) => (
                      <ListItem key={entry.id} divider sx={{ px: 0 }}>
                        <ListItemText
                          primary={prettyStatus(entry.action.replace(/\./g, ' '))}
                          secondary={`${entry.actor_email || 'System'} · ${formatDateTime(entry.created_at)}`}
                          primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}
                        />
                      </ListItem>
                    ))}
                  </List>
                ) : (
                  <Typography variant="body2" color="text.secondary">No panel actions recorded for this company yet.</Typography>
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {canManage ? (
        <Card>
          <CardContent>
            <Stack spacing={2.5}>
              <Typography variant="subtitle1">Manage account</Typography>
              <Typography variant="caption" color="text.secondary">
                Actions below write through to {tenant.product_name} first, then refresh this mirror. Every action is audit-logged with before/after.
              </Typography>

              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {suspended ? (
                  <Button variant="contained" disabled={busy} onClick={() => void handleReactivate()}>
                    Reactivate account
                  </Button>
                ) : (
                  <Button variant="outlined" color="error" disabled={busy} onClick={() => void handleSuspend()}>
                    Suspend account
                  </Button>
                )}
              </Stack>

              <Divider />

              <form onSubmit={handleChangePlan}>
                <Stack spacing={1.5} direction={{ xs: 'column', md: 'row' }} alignItems={{ xs: 'stretch', md: 'flex-end' }}>
                  <TextField select label="Plan" value={selectedPlan} onChange={(e) => setSelectedPlan(e.target.value)} required sx={{ flex: 1 }}>
                    {plans.map((plan) => (
                      <MenuItem key={plan.id} value={plan.code}>{plan.name} ({plan.code})</MenuItem>
                    ))}
                  </TextField>
                  <TextField select label="Status" value={planStatus} onChange={(e) => setPlanStatus(e.target.value)} sx={{ minWidth: 160 }}>
                    <MenuItem value="active">Active</MenuItem>
                    <MenuItem value="trial">Trial</MenuItem>
                    <MenuItem value="suspended">Suspended</MenuItem>
                  </TextField>
                  <Button type="submit" variant="contained" disabled={busy || !selectedPlan}>Change plan</Button>
                </Stack>
              </form>

              <Grid container spacing={2}>
                <Grid item xs={12} md={6}>
                  <form onSubmit={handleExtend}>
                    <Stack spacing={1.5} direction="row" alignItems="flex-end">
                      <TextField label="Extend trial by (days)" type="number" value={extendDays} onChange={(e) => setExtendDays(e.target.value)} sx={{ flex: 1 }} inputProps={{ min: 1, max: 365 }} />
                      <Button type="submit" variant="outlined" disabled={busy}>Extend</Button>
                    </Stack>
                  </form>
                </Grid>
                <Grid item xs={12} md={6}>
                  <form onSubmit={handleRenewal}>
                    <Stack spacing={1.5} direction="row" alignItems="flex-end">
                      <TextField label="Renewal date" type="date" value={renewalDate} onChange={(e) => setRenewalDate(e.target.value)} sx={{ flex: 1 }} slotProps={{ inputLabel: { shrink: true } }} />
                      <Button type="submit" variant="outlined" disabled={busy}>Set renewal</Button>
                    </Stack>
                  </form>
                </Grid>
              </Grid>
            </Stack>
          </CardContent>
        </Card>
      ) : (
        <Alert severity="info">
          <BusinessOutlinedIcon fontSize="small" sx={{ verticalAlign: 'middle', mr: 0.5 }} />
          You have read-only (Support) access — account actions are available to Admins and Super Admins.
        </Alert>
      )}
    </Stack>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <Stack direction="row" spacing={1.5}>
      <Typography variant="body2" color="text.secondary" sx={{ minWidth: { xs: 104, sm: 124 }, flexShrink: 0 }}>
        {label}
      </Typography>
      <Typography variant="body2" fontWeight={500} sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        {value}
      </Typography>
    </Stack>
  );
}

function UsageRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <Stack direction="row" spacing={1.25} alignItems="center">
      <Box sx={{ color: 'primary.main', display: 'flex' }}>{icon}</Box>
      <Typography variant="body2" sx={{ flex: 1 }}>{label}</Typography>
      <Typography variant="body2" fontWeight={600}>{value}</Typography>
    </Stack>
  );
}
