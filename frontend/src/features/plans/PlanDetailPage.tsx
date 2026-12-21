import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Alert,
  Button,
  Chip,
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import CheckOutlinedIcon from '@mui/icons-material/CheckOutlined';
import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import { useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { showSnackbar } from '../../app/uiSlice';
import api, { extractErrorMessage } from '../../services/api';
import { useTopBar } from '../../components/layout/TopBarContext';
import { AppCard, BottomSheet, FormField, ListRow, StatusBadge } from '../../components/ui';
import { useConfirm } from '../../components/common/ConfirmDialog';
import { ErrorStateView, LoadingView } from '../../components/common/StateViews';
import { formatCurrency, prettyStatus } from '../../utils/format';
import { getEnvironmentLabel, getProductBaseName } from '../../utils/products';
import type { Paginated, Plan, Product, Tenant } from '../../types/api';

function limitToText(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

function textToLimit(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) && num >= 0 ? Math.trunc(num) : null;
}

export default function PlanDetailPage() {
  const { id } = useParams<{ id: string }>();
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const user = useSelector((state: RootState) => state.auth.user);
  const canManage = user?.role === 'super_admin' || user?.role === 'admin';

  const [plan, setPlan] = useState<Plan | null>(null);
  const [server, setServer] = useState<Product | null>(null);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  // Edit form
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [monthlyPrice, setMonthlyPrice] = useState('');
  const [yearlyPrice, setYearlyPrice] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [trialDays, setTrialDays] = useState('7');
  const [sortOrder, setSortOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [maxUsers, setMaxUsers] = useState('');
  const [maxProducts, setMaxProducts] = useState('');
  const [auditLogDays, setAuditLogDays] = useState('');
  const [highlightsText, setHighlightsText] = useState('');

  const applyPlan = useCallback((data: Plan) => {
    setPlan(data);
    setName(data.name);
    setTagline(data.tagline || '');
    setMonthlyPrice(data.monthly_price ?? '');
    setYearlyPrice(data.yearly_price ?? '');
    setCurrency(data.currency || 'INR');
    setTrialDays(String(data.trial_days ?? 7));
    setSortOrder(String(data.sort_order ?? 0));
    setIsActive(data.is_active);
    setMaxUsers(limitToText(data.limits?.max_users));
    setMaxProducts(limitToText(data.limits?.max_products));
    setAuditLogDays(limitToText(data.limits?.audit_log_days));
    setHighlightsText((data.highlights ?? []).join('\n'));
  }, []);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<Plan>(`/plans/${id}/`);
      applyPlan(res.data);

      const [tenantsRes, serverRes] = await Promise.allSettled([
        api.get<Paginated<Tenant>>(`/plans/${id}/tenants/`, { params: { page_size: 25 } }),
        api.get<Product>(`/products/${res.data.product_slug}/`),
      ]);
      if (tenantsRes.status === 'fulfilled') setTenants(tenantsRes.value.data.results ?? []);
      if (serverRes.status === 'fulfilled') setServer(serverRes.value.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load this plan.'));
    } finally {
      setLoading(false);
    }
  }, [id, applyPlan]);

  useEffect(() => {
    void load();
  }, [load]);

  const productBase = server ? getProductBaseName(server.name) : plan?.product_name || 'Product';
  const envLabel = server
    ? getEnvironmentLabel(server.environment, server.base_url)
    : plan?.product_slug || '';
  const scopeLabel = `${productBase} · ${envLabel}`;

  const topRightAction = useMemo(
    () => (
      <Stack direction="row" spacing={0.25}>
        <IconButton aria-label="Refresh plan" onClick={() => void load()} disabled={loading}>
          <RefreshOutlinedIcon />
        </IconButton>
        {canManage && plan && (
          <IconButton
            aria-label="Edit plan"
            onClick={() => {
              setSheetError(null);
              setEditOpen(true);
            }}
          >
            <EditOutlinedIcon />
          </IconButton>
        )}
      </Stack>
    ),
    [load, loading, canManage, plan]
  );

  useTopBar({
    title: plan?.name || 'Plan',
    subtitle: plan ? scopeLabel : undefined,
    rightAction: topRightAction,
  });

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!plan) return;
    setBusy(true);
    setSheetError(null);
    try {
      const limits: Record<string, number | null> = {
        ...(plan.limits ?? {}),
        max_users: textToLimit(maxUsers),
        max_products: textToLimit(maxProducts),
        audit_log_days: textToLimit(auditLogDays),
      };
      const res = await api.patch<Plan>(`/plans/${plan.id}/`, {
        name: name.trim(),
        tagline: tagline.trim(),
        monthly_price: monthlyPrice.trim() === '' ? null : monthlyPrice.trim(),
        yearly_price: yearlyPrice.trim() === '' ? null : yearlyPrice.trim(),
        currency: currency.trim() || 'INR',
        trial_days: Math.max(0, Number(trialDays) || 0),
        sort_order: Math.trunc(Number(sortOrder) || 0),
        is_active: isActive,
        limits,
        highlights: highlightsText.split('\n').map((l) => l.trim()).filter(Boolean),
      });
      applyPlan(res.data);
      setEditOpen(false);
      dispatch(
        showSnackbar({
          message: 'Saved in Admin. Use Push to update the live server.',
          severity: 'success',
        })
      );
    } catch (err) {
      setSheetError(extractErrorMessage(err, 'Could not save plan.'));
    } finally {
      setBusy(false);
    }
  };

  const handlePush = async () => {
    if (!plan) return;
    const isProd = server?.environment === 'production';
    const ok = await confirm({
      title: `Push ${plan.name} changes?`,
      scope: scopeLabel,
      message: isProd
        ? 'This updates live pricing and limits in Production immediately.'
        : 'This updates pricing and limits on the target server.',
      confirmLabel: 'Push changes',
      destructive: isProd,
    });
    if (!ok) return;

    setBusy(true);
    try {
      const res = await api.post<Plan>(`/plans/${plan.id}/push-to-product/`, {});
      applyPlan(res.data);
      dispatch(showSnackbar({ message: 'Plan pushed to server.', severity: 'success' }));
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Push failed.'), severity: 'error' }));
    } finally {
      setBusy(false);
    }
  };

  const featuresByCategory = useMemo(() => {
    const groups = new Map<string, Plan['feature_rows']>();
    for (const row of plan?.feature_rows ?? []) {
      const key = row.category || 'Extras';
      const list = groups.get(key) ?? [];
      list.push(row);
      groups.set(key, list);
    }
    return [...groups.entries()];
  }, [plan]);

  if (loading && !plan) return <LoadingView rows={3} />;
  if (error || !plan) {
    return <ErrorStateView message={error || 'Plan not found.'} onRetry={() => void load()} />;
  }

  return (
    <Stack spacing={2.5}>
      <AppCard>
        <Stack spacing={2}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1.5}>
            <Stack spacing={0.25} sx={{ minWidth: 0 }}>
              <Typography variant="h5" noWrap>
                {plan.name}
              </Typography>
              <Typography variant="body2" color="text.secondary" noWrap>
                {formatCurrency(plan.monthly_price, plan.currency)}/mo · {formatCurrency(plan.yearly_price, plan.currency)}/yr
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {plan.trial_days}-day trial · {plan.tenants_count} companies
              </Typography>
            </Stack>
            <StatusBadge status={plan.status} withDot />
          </Stack>

          {canManage && (
            <Stack direction="row" spacing={1.25}>
              <Button
                variant="contained"
                startIcon={<EditOutlinedIcon fontSize="small" />}
                onClick={() => {
                  setSheetError(null);
                  setEditOpen(true);
                }}
                sx={{ flex: 1 }}
              >
                Edit plan
              </Button>
              <Button
                variant="outlined"
                startIcon={<CloudUploadOutlinedIcon fontSize="small" />}
                disabled={busy || !plan.external_id}
                onClick={() => void handlePush()}
                sx={{ flex: 1 }}
              >
                Push live
              </Button>
            </Stack>
          )}
        </Stack>
      </AppCard>

      <AppCard padding={0}>
        <ListRow title="Max users" subtitle={plan.limits?.max_users == null ? 'Unlimited' : String(plan.limits.max_users)} />
        <ListRow title="Max products" subtitle={plan.limits?.max_products == null ? 'Unlimited' : String(plan.limits.max_products)} />
        <ListRow title="Audit log retention" subtitle={plan.limits?.audit_log_days == null ? 'Unlimited' : `${plan.limits.audit_log_days} days`} divider={false} />
      </AppCard>

      {featuresByCategory.length > 0 && (
        <AppCard>
          <Stack spacing={1.5}>
            <Typography variant="subtitle1">Features</Typography>
            {featuresByCategory.map(([category, rows]) => (
              <Stack key={category} spacing={0.75}>
                <Typography variant="caption" color="text.secondary" fontWeight={600}>
                  {category.toUpperCase()}
                </Typography>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                  {rows.map((row) => (
                    <Chip
                      key={row.id}
                      size="small"
                      variant="outlined"
                      color={row.is_enabled ? 'success' : 'default'}
                      icon={row.is_enabled ? <CheckOutlinedIcon fontSize="small" /> : <CloseOutlinedIcon fontSize="small" />}
                      label={
                        row.value_label
                          ? `${row.display_label || row.feature_key} — ${row.value_label}`
                          : row.display_label || prettyStatus(row.feature_key)
                      }
                    />
                  ))}
                </Stack>
              </Stack>
            ))}
          </Stack>
        </AppCard>
      )}

      {tenants.length > 0 && (
        <Stack spacing={1}>
          <Typography variant="subtitle1">Companies on plan</Typography>
          <AppCard padding={0}>
            {tenants.map((t, idx) => (
              <ListRow
                key={t.id}
                title={t.name}
                subtitle={t.owner_email || t.owner_name || '—'}
                badge={t.subscription ? <StatusBadge status={t.subscription.status} /> : undefined}
                showChevron
                divider={idx < tenants.length - 1}
                onClick={() => navigate(`/users/${t.id}`)}
              />
            ))}
          </AppCard>
        </Stack>
      )}

      <BottomSheet
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={`Edit ${plan.name}`}
        subtitle={scopeLabel}
        footer={
          <>
            <Button variant="outlined" onClick={() => setEditOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="edit-plan-form" variant="contained" disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </>
        }
      >
        <form id="edit-plan-form" onSubmit={handleSave}>
          <Stack spacing={2}>
            {sheetError && <Alert severity="error">{sheetError}</Alert>}
            <FormField label="Plan name" value={name} onChange={(e) => setName(e.target.value)} required />
            <FormField label="Tagline" value={tagline} onChange={(e) => setTagline(e.target.value)} />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <FormField label="Monthly price" type="number" inputMode="decimal" value={monthlyPrice} onChange={(e) => setMonthlyPrice(e.target.value)} />
              <FormField label="Yearly price" type="number" inputMode="decimal" value={yearlyPrice} onChange={(e) => setYearlyPrice(e.target.value)} />
              <FormField label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)} />
            </Stack>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <FormField label="Max users (blank = unlimited)" inputMode="numeric" value={maxUsers} onChange={(e) => setMaxUsers(e.target.value)} />
              <FormField label="Max products" inputMode="numeric" value={maxProducts} onChange={(e) => setMaxProducts(e.target.value)} />
              <FormField label="Audit log days" inputMode="numeric" value={auditLogDays} onChange={(e) => setAuditLogDays(e.target.value)} />
            </Stack>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <FormField label="Trial days" type="number" inputMode="numeric" value={trialDays} onChange={(e) => setTrialDays(e.target.value)} />
              <FormField label="Sort order" type="number" inputMode="numeric" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
            </Stack>
            <FormControlLabel
              control={<Switch checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />}
              label="Active (assignable)"
              sx={{ minHeight: 44 }}
            />
            <FormField
              label="Highlights (one per line)"
              value={highlightsText}
              onChange={(e) => setHighlightsText(e.target.value)}
              multiline
              minRows={3}
            />
          </Stack>
        </form>
      </BottomSheet>
    </Stack>
  );
}
