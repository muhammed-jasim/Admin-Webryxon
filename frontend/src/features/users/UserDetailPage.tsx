import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Alert,
  Button,
  ButtonBase,
  Chip,
  Divider,
  FormControlLabel,
  IconButton,
  LinearProgress,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined';
import CheckCircleOutlineOutlinedIcon from '@mui/icons-material/CheckCircleOutlineOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import GroupAddOutlinedIcon from '@mui/icons-material/GroupAddOutlined';
import MoreVertOutlinedIcon from '@mui/icons-material/MoreVertOutlined';
import RadioButtonUncheckedOutlinedIcon from '@mui/icons-material/RadioButtonUncheckedOutlined';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import SwapHorizOutlinedIcon from '@mui/icons-material/SwapHorizOutlined';
import UpdateOutlinedIcon from '@mui/icons-material/UpdateOutlined';
import VpnKeyOutlinedIcon from '@mui/icons-material/VpnKeyOutlined';
import { useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { showSnackbar } from '../../app/uiSlice';
import api, { extractErrorMessage } from '../../services/api';
import { useTopBar } from '../../components/layout/TopBarContext';
import {
  AppCard,
  BottomSheet,
  FormField,
  ListRow,
  SegmentedControl,
  StatusBadge,
} from '../../components/ui';
import { useConfirm } from '../../components/common/ConfirmDialog';
import { EmptyStateView, ErrorStateView, LoadingView } from '../../components/common/StateViews';
import { formatCurrency, formatDate, formatDateTime, formatRelative, prettyStatus } from '../../utils/format';
import { addDaysISO, addMonthsISO, expiryDateOf, todayISO } from '../../utils/expiry';
import { ExpiryBadge, daysLeftLabel } from './UsersPage';
import { getEnvironmentLabel, getProductBaseName, isSpeakAdapter } from '../../utils/products';
import type { Paginated, Plan, Product, TenantDetail, TenantUser } from '../../types/api';

const SPEAK_LANGUAGES = [
  { value: 'malayalam', label: 'Malayalam' },
  { value: 'hindi', label: 'Hindi' },
  { value: 'tamil', label: 'Tamil' },
  { value: 'telugu', label: 'Telugu' },
  { value: 'kannada', label: 'Kannada' },
  { value: 'bengali', label: 'Bengali' },
  { value: 'arabic', label: 'Arabic' },
  { value: 'spanish', label: 'Spanish' },
  { value: 'portuguese', label: 'Portuguese' },
  { value: 'indonesian', label: 'Indonesian' },
  { value: 'vietnamese', label: 'Vietnamese' },
  { value: 'english', label: 'English Only' },
];

const SPEAK_LEVELS = [
  { value: 'beginner', label: 'Beginner (More Native Language)' },
  { value: 'intermediate', label: 'Intermediate (Balanced)' },
  { value: 'advanced', label: 'Advanced (Mostly English)' },
];

function formatDuration(seconds: number | null | undefined): string {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (total < 60) return `${total}s`;
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  if (mins < 60) return rem ? `${mins}m ${rem}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

type DetailTab = 'overview' | 'billing' | 'users' | 'activity';

export default function UserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const dispatch = useDispatch<AppDispatch>();
  const confirm = useConfirm();
  const user = useSelector((state: RootState) => state.auth.user);
  const canManage = user?.role === 'super_admin' || user?.role === 'admin';

  const [tenant, setTenant] = useState<TenantDetail | null>(null);
  const [server, setServer] = useState<Product | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<DetailTab>('overview');

  // Menus & BottomSheets
  const [topMenuAnchor, setTopMenuAnchor] = useState<HTMLElement | null>(null);
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [planSheetOpen, setPlanSheetOpen] = useState(false);
  const [extendSheetOpen, setExtendSheetOpen] = useState(false);
  const [userLimitSheetOpen, setUserLimitSheetOpen] = useState(false);
  const [resetUser, setResetUser] = useState<TenantUser | null>(null);
  const [userMenuAnchor, setUserMenuAnchor] = useState<HTMLElement | null>(null);
  const [userMenuTarget, setUserMenuTarget] = useState<TenantUser | null>(null);
  const [selectedActivity, setSelectedActivity] = useState<NonNullable<TenantDetail['recent_activity']>[number] | null>(null);

  // Forms
  const [editForm, setEditForm] = useState<Record<string, string>>({});
  const [speakEditForm, setSpeakEditForm] = useState({
    full_name: '',
    email: '',
    native_language: 'malayalam',
    preferred_language_level: 'beginner',
    country: 'IN',
    daily_goal_minutes: '60',
    onboarding_completed: false,
    is_active: true,
  });
  const [selectedPlan, setSelectedPlan] = useState('');
  const [planExpiryDate, setPlanExpiryDate] = useState('');
  const [extendDays, setExtendDays] = useState('7');
  const [extraUsersInput, setExtraUsersInput] = useState('0');
  const [extraUsersNotes, setExtraUsersNotes] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [sheetError, setSheetError] = useState<string | null>(null);

  const applyTenant = useCallback((data: TenantDetail) => {
    setTenant(data);
    if (data.subscription?.plan_code) setSelectedPlan(data.subscription.plan_code);
    setEditForm({
      name: data.name || '',
      phone: data.phone || '',
      address: data.address || '',
      tax_number: data.tax_number || '',
      state: data.state || '',
      country_code: data.country_code || '',
      currency_code: data.currency_code || '',
      industry_profile_code: data.industry_profile_code || '',
      industry_subtype: data.industry_subtype || '',
      owner_name: data.owner_name || '',
      owner_email: data.owner_email || '',
      owner_phone: data.owner_phone || '',
    });
    const lp = data.learner_profile;
    setSpeakEditForm({
      full_name: lp?.full_name ?? data.owner_name ?? data.name ?? '',
      email: lp?.email ?? data.owner_email ?? '',
      native_language: lp?.native_language ?? data.industry_profile_code ?? 'malayalam',
      preferred_language_level: lp?.preferred_language_level ?? data.industry_subtype ?? 'beginner',
      country: lp?.country ?? data.country_code ?? 'IN',
      daily_goal_minutes: String(lp?.daily_goal_minutes ?? 60),
      onboarding_completed: lp?.onboarding_completed ?? data.is_onboarded,
      is_active: lp?.is_active ?? data.is_active,
    });
  }, []);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<TenantDetail>(`/tenants/${id}/`);
      applyTenant(res.data);

      if (!res.data.company_users?.length) {
        try {
          const usersRes = await api.get<TenantUser[]>(`/tenants/${id}/users/`);
          if (usersRes.data.length) {
            setTenant((prev) => (prev ? { ...prev, company_users: usersRes.data } : prev));
          }
        } catch {
          // keep mirror copy
        }
      }

      const [plansRes, serverRes] = await Promise.allSettled([
        api.get<Paginated<Plan>>('/plans/', {
          params: { product: res.data.product_slug, page_size: 100 },
        }),
        api.get<Product>(`/products/${res.data.product_slug}/`),
      ]);
      if (plansRes.status === 'fulfilled') setPlans(plansRes.value.data.results ?? []);
      if (serverRes.status === 'fulfilled') setServer(serverRes.value.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load this company.'));
    } finally {
      setLoading(false);
    }
  }, [id, applyTenant]);

  useEffect(() => {
    void load();
  }, [load]);

  const productBase = server ? getProductBaseName(server.name) : tenant?.product_name || 'Product';
  const envLabel = server
    ? getEnvironmentLabel(server.environment, server.base_url)
    : tenant?.product_slug || '';
  const scopeLabel = `${productBase} · ${envLabel}`;
  const isSpeak = isSpeakAdapter(tenant?.product_adapter_key || server?.adapter_key);

  const handleRefresh = useCallback(async () => {
    if (!tenant) return;
    setRefreshing(true);
    try {
      const res = await api.post<TenantDetail>(`/tenants/${tenant.id}/refresh/`, {});
      applyTenant(res.data);
      dispatch(showSnackbar({ message: 'Refreshed live data.', severity: 'success' }));
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Refresh failed.'), severity: 'error' }));
    } finally {
      setRefreshing(false);
    }
  }, [tenant, applyTenant, dispatch]);

  const topRightAction = useMemo(
    () => (
      <Stack direction="row" spacing={0.25}>
        {canManage && tenant && (
          <IconButton
            aria-label={isSpeak ? 'Refresh from Speak' : 'Refresh from ERP'}
            onClick={() => void handleRefresh()}
            disabled={refreshing || busy}
          >
            <RefreshOutlinedIcon />
          </IconButton>
        )}
        {canManage && tenant && (
          <IconButton
            aria-label={isSpeak ? 'User actions' : 'Company actions'}
            onClick={(e) => setTopMenuAnchor(e.currentTarget)}
          >
            <MoreVertOutlinedIcon />
          </IconButton>
        )}
      </Stack>
    ),
    [canManage, tenant, handleRefresh, refreshing, busy, isSpeak]
  );

  useTopBar({
    title: tenant?.name || (isSpeak ? 'User' : 'Company'),
    subtitle: tenant ? scopeLabel : undefined,
    rightAction: topRightAction,
  });

  const runAction = async (path: string, payload: Record<string, unknown>, successMessage: string) => {
    setBusy(true);
    setSheetError(null);
    try {
      await api.post(path, payload);
      dispatch(showSnackbar({ message: successMessage, severity: 'success' }));
      await load();
      return true;
    } catch (err) {
      const msg = extractErrorMessage(err, 'Action failed.');
      setSheetError(msg);
      dispatch(showSnackbar({ message: msg, severity: 'error' }));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSuspend = async () => {
    if (!tenant) return;
    const ok = await confirm({
      title: `Suspend ${tenant.name}?`,
      scope: scopeLabel,
      message:
        'Suspends this company immediately in the product. Existing data remains readable, but writes are blocked until reactivated.',
      confirmLabel: 'Suspend',
      destructive: true,
    });
    if (!ok) return;
    await runAction(`/tenants/${tenant.id}/suspend/`, {}, 'Account suspended.');
  };

  const handleReactivate = async () => {
    if (!tenant) return;
    const ok = await confirm({
      title: `Reactivate ${tenant.name}?`,
      scope: scopeLabel,
      message: 'Restores active access for this company in the product.',
      confirmLabel: 'Reactivate',
    });
    if (!ok) return;
    await runAction(`/tenants/${tenant.id}/reactivate/`, {}, 'Account reactivated.');
  };

  const handleEditSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!tenant) return;
    setBusy(true);
    setSheetError(null);
    try {
      if (isSpeak) {
        const goalNum = Math.trunc(Number(speakEditForm.daily_goal_minutes));
        if (!Number.isFinite(goalNum) || goalNum < 5 || goalNum > 180) {
          setSheetError('Daily goal must be between 5 and 180 minutes.');
          setBusy(false);
          return;
        }
        const country = speakEditForm.country.trim().toUpperCase();
        if (country.length !== 2) {
          setSheetError('Country must be a 2-letter ISO code (e.g. IN, US).');
          setBusy(false);
          return;
        }
        const res = await api.post<TenantDetail>(`/tenants/${tenant.id}/update-profile/`, {
          full_name: speakEditForm.full_name.trim(),
          email: speakEditForm.email.trim(),
          native_language: speakEditForm.native_language,
          preferred_language_level: speakEditForm.preferred_language_level,
          country,
          daily_goal_minutes: goalNum,
          onboarding_completed: speakEditForm.onboarding_completed,
          is_active: speakEditForm.is_active,
        });
        applyTenant(res.data);
        setEditOpen(false);
        dispatch(showSnackbar({ message: 'User updated.', severity: 'success' }));
        return;
      }
      const payload: Record<string, string> = {};
      for (const [key, value] of Object.entries(editForm)) {
        const trimmed = (value || '').trim();
        if (trimmed || ['phone', 'address', 'tax_number', 'state', 'owner_phone'].includes(key)) {
          payload[key] = trimmed;
        }
      }
      const res = await api.post<TenantDetail>(`/tenants/${tenant.id}/update-profile/`, payload);
      applyTenant(res.data);
      setEditOpen(false);
      dispatch(showSnackbar({ message: 'Company updated.', severity: 'success' }));
    } catch (err) {
      setSheetError(extractErrorMessage(err, 'Update failed.'));
    } finally {
      setBusy(false);
    }
  };

  // --- Change plan sheet (plan + expiry in one save) ---
  const TRIAL_OPTION = '__trial__';
  const currentExpiryISO = () => expiryDateOf(tenant?.subscription)?.slice(0, 10) || '';
  const futureExpiryBase = () => {
    const cur = currentExpiryISO();
    return cur && cur >= todayISO() ? cur : todayISO();
  };
  const expiryError = !planExpiryDate
    ? 'Choose an expiry date.'
    : planExpiryDate < todayISO()
      ? 'Expiry date must not be in the past.'
      : null;

  const openChangePlan = () => {
    if (!tenant) return;
    setSheetError(null);
    // Pre-select the current plan (Trial pseudo-option when trialing on ERP); keep a
    // still-valid expiry, otherwise default to today.
    const isTrial = !isSpeak && tenant.subscription?.status === 'trial';
    setSelectedPlan(isTrial ? TRIAL_OPTION : tenant.subscription?.plan_code || plans[0]?.code || '');
    const cur = currentExpiryISO();
    setPlanExpiryDate(cur && cur >= todayISO() ? cur : todayISO());
    setPlanSheetOpen(true);
  };

  const applyExpiryShortcut = (days: number) => {
    setPlanExpiryDate(addDaysISO(futureExpiryBase(), days));
  };

  const submitChangePlan = async () => {
    if (!tenant || !selectedPlan || busy || expiryError) return;
    const isTrial = selectedPlan === TRIAL_OPTION;
    const planName = isTrial ? 'Trial' : plans.find((p) => p.code === selectedPlan)?.name || selectedPlan;
    const planCode = isTrial ? tenant.subscription?.plan_code || 'pro' : selectedPlan;
    const oldPlanName =
      tenant.subscription?.plan?.name || tenant.subscription?.plan_code || 'No plan';
    const oldExpiry = expiryDateOf(tenant.subscription);
    const ok = await confirm({
      title: 'Confirm plan change',
      message: `Set ${tenant.name} from ${oldPlanName}${oldExpiry ? ` (until ${formatDate(oldExpiry)})` : ''} to ${planName} until ${formatDate(planExpiryDate)}?`,
      confirmLabel: 'Confirm',
    });
    if (!ok || busy) return;
    const saved = await runAction(
      `/tenants/${tenant.id}/change-plan/`,
      { plan_code: planCode, status: isTrial ? 'trial' : 'active', renewal_date: planExpiryDate },
      `${tenant.name} is now on ${planName} until ${formatDate(planExpiryDate)}.`
    );
    if (saved) setPlanSheetOpen(false);
  };

  const openExtend = () => {
    if (!tenant) return;
    setSheetError(null);
    setExtendDays('7');
    setExtendSheetOpen(true);
  };

  const submitExtend = async () => {
    if (!tenant || busy) return;
    const days = Number(extendDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      setSheetError('Enter between 1 and 365 days.');
      return;
    }
    const sub = tenant.subscription;
    const isTrial = sub?.status === 'trial';
    const currentEnd = (isTrial ? sub?.trial_end?.slice(0, 10) : expiryDateOf(sub)?.slice(0, 10)) || '';
    const base = currentEnd && currentEnd >= todayISO() ? currentEnd : todayISO();
    const newEnd = addDaysISO(base, days);
    const planName = sub?.plan?.name || sub?.plan_code || 'Trial';
    const ok = await confirm({
      title: isTrial ? 'Confirm trial extension' : 'Confirm extension',
      message: isTrial
        ? `Extend trial for ${tenant.name} from ${formatDate(currentEnd || null)} by ${days} day(s) until ${formatDate(newEnd)}?`
        : `Extend ${tenant.name} (${planName}) from ${formatDate(currentEnd || null)} until ${formatDate(newEnd)}?`,
      confirmLabel: 'Confirm',
    });
    if (!ok || busy) return;
    const saved = isTrial
      ? await runAction(
          `/tenants/${tenant.id}/extend-trial/`,
          { days },
          `Trial extended — ${tenant.name} trial now ends ${formatDate(newEnd)}.`
        )
      : await runAction(
          `/tenants/${tenant.id}/set-renewal/`,
          { renewal_date: newEnd },
          `${tenant.name} extended (${planName}) until ${formatDate(newEnd)}.`
        );
    if (saved) setExtendSheetOpen(false);
  };

  const openUserLimit = () => {
    if (!tenant) return;
    setSheetError(null);
    setExtraUsersInput(String(tenant.subscription?.extra_users ?? 0));
    setExtraUsersNotes('');
    setUserLimitSheetOpen(true);
  };

  const submitUserLimit = async () => {
    if (!tenant || busy) return;
    const extraVal = Number(extraUsersInput);
    if (!Number.isInteger(extraVal) || extraVal < 0 || extraVal > 1000) {
      setSheetError('Enter a whole number between 0 and 1000.');
      return;
    }
    const base = tenant.plan_detail?.limits?.max_users;
    const oldExtra = tenant.subscription?.extra_users ?? 0;
    const oldTotal = base === null || base === undefined ? 'Unlimited' : String(base + oldExtra);
    const newTotal = base === null || base === undefined ? 'Unlimited' : String(base + extraVal);
    const ok = await confirm({
      title: 'Confirm user limit update',
      scope: scopeLabel,
      message: `Update extra user seats for ${tenant.name} from +${oldExtra} (${oldTotal} total) to +${extraVal} (${newTotal} total)?`,
      confirmLabel: 'Confirm',
    });
    if (!ok || busy) return;
    const payload: Record<string, unknown> = { extra_users: extraVal };
    if (extraUsersNotes.trim()) payload.notes = extraUsersNotes.trim();
    const saved = await runAction(
      `/tenants/${tenant.id}/set-extra-users/`,
      payload,
      base === null || base === undefined
        ? `Extra user seats updated to +${extraVal}.`
        : `${tenant.name} user limit updated to ${newTotal} (${base} plan + ${extraVal} extra).`
    );
    if (saved) setUserLimitSheetOpen(false);
  };

  const handleSetUserActive = async (target: TenantUser) => {
    if (!tenant) return;
    const nextActive = !target.is_active;
    if (!nextActive) {
      const ok = await confirm({
        title: `Deactivate ${target.full_name || target.email}?`,
        scope: `${tenant.name} · ${scopeLabel}`,
        message: 'This user will no longer be able to sign in. Their company data remains intact.',
        confirmLabel: 'Deactivate',
        destructive: true,
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const res = await api.post<TenantUser>(`/tenants/${tenant.id}/users/${target.id}/set-active/`, {
        is_active: nextActive,
      });
      setTenant((prev) =>
        prev
          ? {
              ...prev,
              company_users: (prev.company_users ?? []).map((u) => (u.id === res.data.id ? res.data : u)),
            }
          : prev
      );
      dispatch(
        showSnackbar({
          message: `${target.email} ${nextActive ? 'activated' : 'deactivated'}.`,
          severity: 'success',
        })
      );
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'User update failed.'), severity: 'error' }));
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!tenant || !resetUser) return;
    setBusy(true);
    setSheetError(null);
    try {
      const res = await api.post(`/tenants/${tenant.id}/users/${resetUser.id}/reset-password/`, {
        new_password: newPassword,
      });
      setResetUser(null);
      setNewPassword('');
      dispatch(
        showSnackbar({
          message: (res.data as { detail?: string })?.detail || 'Password updated.',
          severity: 'success',
        })
      );
    } catch (err) {
      setSheetError(extractErrorMessage(err, 'Password reset failed.'));
    } finally {
      setBusy(false);
    }
  };

  if (loading && !tenant) return <LoadingView rows={4} />;
  if (error || !tenant) {
    return (
      <ErrorStateView
        message={error || 'Company not found.'}
        onRetry={() => void load()}
      />
    );
  }

  const sub = tenant.subscription;
  const usage = tenant.usage_summary ?? {};
  const suspended = sub?.status === 'suspended';
  const planDetail = tenant.plan_detail ?? null;
  const companyUsers = tenant.company_users ?? [];
  const activity = tenant.recent_activity ?? [];
  const baseMaxUsers = planDetail?.limits?.max_users;
  const extraUsers = sub?.extra_users ?? 0;
  const effectiveMaxUsers =
    baseMaxUsers === null || baseMaxUsers === undefined ? null : baseMaxUsers + extraUsers;
  const extraUsersNum = Number(extraUsersInput);
  const extraUsersValid =
    extraUsersInput.trim() !== '' &&
    Number.isInteger(extraUsersNum) &&
    extraUsersNum >= 0 &&
    extraUsersNum <= 1000;
  const previewTotalUsers =
    baseMaxUsers === null || baseMaxUsers === undefined
      ? null
      : extraUsersValid
        ? baseMaxUsers + extraUsersNum
        : null;

  const daysUntil = (iso: string | null | undefined): number | null => {
    if (!iso) return null;
    return Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000);
  };
  const trialDaysLeft = sub?.status === 'trial' ? daysUntil(sub.trial_end) : null;
  const renewalDaysLeft = daysUntil(sub?.renewal_date);

  const isTrialSub = tenant.subscription?.status === 'trial';
  const extCurrentEnd =
    (isTrialSub
      ? tenant.subscription?.trial_end?.slice(0, 10)
      : expiryDateOf(tenant.subscription)?.slice(0, 10)) || '';
  const extBase = extCurrentEnd && extCurrentEnd >= todayISO() ? extCurrentEnd : todayISO();
  const extDaysNum = Number(extendDays);
  const extNewEnd =
    Number.isInteger(extDaysNum) && extDaysNum > 0 ? addDaysISO(extBase, extDaysNum) : '';
  const planOptions = [
    ...(!isSpeak
      ? [
          {
            code: '__trial__',
            name: 'Trial',
            caption: isTrialSub ? 'Free trial access' : 'Switch to trial access',
            isCurrent: isTrialSub,
          },
        ]
      : []),
    ...plans.map((p) => {
      const priceText =
        p.monthly_price !== null
          ? `${formatCurrency(p.monthly_price, p.currency)}/mo`
          : p.yearly_price !== null
            ? `${formatCurrency(p.yearly_price, p.currency)}/yr`
            : 'Custom';
      const caption = isSpeak
        ? `${priceText}${
            p.limits?.daily_limit_minutes ? ` · ${p.limits.daily_limit_minutes} min/day` : ''
          }`
        : `${formatCurrency(p.monthly_price, p.currency)}/mo · Users: ${
            p.limits?.max_users === null || p.limits?.max_users === undefined
              ? 'Unlimited'
              : extraUsers > 0
                ? `${p.limits.max_users + extraUsers} (${p.limits.max_users} + ${extraUsers} extra)`
                : p.limits.max_users
          }`;
      return {
        code: p.code,
        name: p.name,
        caption,
        isCurrent: tenant.subscription?.plan_code === p.code && !isTrialSub,
      };
    }),
  ];

  const summaryHint =
    trialDaysLeft !== null
      ? trialDaysLeft > 0
        ? `${trialDaysLeft} trial day(s) left`
        : 'Trial ended'
      : sub?.status === 'active' && renewalDaysLeft !== null
        ? renewalDaysLeft >= 0
          ? `Renews in ${renewalDaysLeft}d`
          : 'Renewal overdue'
        : `Signed up ${formatDate(tenant.external_created_at || tenant.created_at)}`;

  return (
    <Stack spacing={2.5}>
      {/* Compact Header Summary Card */}
      <AppCard>
        <Stack spacing={2}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1.5}>
            <Stack spacing={0.25} sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="h5" noWrap>
                {tenant.name}
              </Typography>
              <Typography variant="body2" color="text.secondary" noWrap>
                {tenant.owner_email || tenant.owner_name || 'No owner'}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap>
                {sub?.plan?.name || sub?.plan_code || 'No plan'} · {summaryHint}
              </Typography>
            </Stack>
            {sub && <StatusBadge status={sub.status} withDot />}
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
                Edit
              </Button>
              <Button
                variant="outlined"
                startIcon={<SwapHorizOutlinedIcon fontSize="small" />}
                onClick={openChangePlan}
                sx={{ flex: 1 }}
              >
                Change plan
              </Button>
            </Stack>
          )}
        </Stack>
      </AppCard>

      <SegmentedControl
        ariaLabel={isSpeak ? 'User sections' : 'Company sections'}
        fullWidth
        value={tab}
        onChange={(v) => setTab(v as DetailTab)}
        options={[
          { value: 'overview', label: 'Overview' },
          { value: 'billing', label: isSpeak ? 'Plan' : 'Billing' },
          { value: 'users', label: isSpeak ? 'Access' : 'Users', count: companyUsers.length },
          { value: 'activity', label: 'Log' },
        ]}
      />

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <Stack spacing={2}>
          {isSpeak ? (
            <>
              <AppCard padding={0}>
                <ListRow title="Full name" subtitle={tenant.learner_profile?.full_name || tenant.owner_name || '—'} />
                <ListRow title="Email" subtitle={tenant.learner_profile?.email || tenant.owner_email || '—'} />
                <ListRow
                  title="Native language"
                  subtitle={tenant.learner_profile?.native_language_label || tenant.industry_profile || '—'}
                />
                <ListRow
                  title="Language level"
                  subtitle={
                    tenant.learner_profile?.preferred_language_level_label ||
                    prettyStatus(tenant.industry_subtype || '') ||
                    '—'
                  }
                />
                <ListRow title="Country" subtitle={tenant.learner_profile?.country || tenant.country_code || '—'} />
                <ListRow
                  title="Daily goal"
                  subtitle={`${tenant.learner_profile?.daily_goal_minutes ?? 60} min/day`}
                />
                <ListRow
                  title="Onboarding"
                  subtitle={
                    (tenant.learner_profile?.onboarding_completed ?? tenant.is_onboarded)
                      ? 'Completed'
                      : 'Pending'
                  }
                />
                <ListRow
                  title="Practice summary"
                  subtitle={`${Number(usage.total_sessions || 0)} sessions · ${formatDuration(
                    Number(usage.total_seconds_practiced || 0)
                  )} total · ${formatDuration(Number(usage.seconds_used_today || 0))} today`}
                  divider={false}
                />
              </AppCard>
              {(tenant.recent_sessions ?? []).length > 0 && (
                <Stack spacing={1}>
                  <Typography variant="subtitle1">Recent practice sessions</Typography>
                  <AppCard padding={0}>
                    {(tenant.recent_sessions ?? []).map((session, idx, arr) => (
                      <ListRow
                        key={session.id}
                        title={session.topic_label || prettyStatus(session.topic)}
                        subtitle={session.started_at ? formatDateTime(session.started_at) : '—'}
                        badge={<Typography variant="caption" color="text.secondary">{formatDuration(session.duration_seconds)}</Typography>}
                        divider={idx < arr.length - 1}
                      />
                    ))}
                  </AppCard>
                </Stack>
              )}
            </>
          ) : (
            <AppCard padding={0}>
              <ListRow title="Owner" subtitle={tenant.owner_name || '—'} />
              <ListRow title="Email" subtitle={tenant.owner_email || '—'} />
              <ListRow title="Phone" subtitle={tenant.owner_phone || tenant.phone || '—'} />
              <ListRow
                title="Industry"
                subtitle={tenant.industry_profile || tenant.industry_profile_code || '—'}
              />
              <ListRow
                title="Full business profile"
                subtitle="Address, tax ID, currency, onboarding status"
                showChevron
                divider={false}
                onClick={() => setProfileSheetOpen(true)}
              />
            </AppCard>
          )}
        </Stack>
      )}

      {/* BILLING */}
      {tab === 'billing' && (
        <Stack spacing={2}>
          <AppCard padding={0}>
            <ListRow
              title="Current plan"
              subtitle={
                planDetail
                  ? `${formatCurrency(planDetail.monthly_price, planDetail.currency)}/mo`
                  : sub?.plan_code || 'No plan assigned'
              }
              badge={
                sub ? (
                  <Stack direction="row" spacing={0.75} alignItems="center">
                    <ExpiryBadge sub={sub} />
                    <StatusBadge status={sub.status} />
                  </Stack>
                ) : undefined
              }
            />
            <ListRow
              title="Expiry date"
              subtitle={
                expiryDateOf(sub)
                  ? `Until ${formatDate(expiryDateOf(sub))}${
                      sub?.days_to_expiry !== null && sub?.days_to_expiry !== undefined
                        ? sub.days_to_expiry >= 0
                          ? ` · ${sub.days_to_expiry} day(s) left`
                          : ` · ${Math.abs(sub.days_to_expiry)} day(s) overdue`
                        : ''
                    }`
                  : '—'
              }
              divider={false}
            />
          </AppCard>

          {isSpeak ? (
            <AppCard>
              <Stack spacing={1.5}>
                <Typography variant="subtitle2">Today&apos;s practice usage</Typography>
                <LimitBar
                  label="Minutes used today"
                  used={Math.round(Number(usage.seconds_used_today || 0) / 60)}
                  limit={
                    Number(usage.daily_limit_seconds || planDetail?.limits?.daily_limit_seconds || 0) > 0
                      ? Math.round(
                          Number(usage.daily_limit_seconds || planDetail?.limits?.daily_limit_seconds || 0) / 60
                        )
                      : 0
                  }
                />
                <Typography variant="caption" color="text.secondary">
                  Total sessions: {Number(usage.total_sessions || 0)} · Total practiced:{' '}
                  {formatDuration(Number(usage.total_seconds_practiced || 0))}
                </Typography>
              </Stack>
            </AppCard>
          ) : (
            planDetail && (
              <AppCard>
                <Stack spacing={1.5}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="subtitle2">Usage limits</Typography>
                    {canManage && (
                      <Button
                        size="small"
                        startIcon={<GroupAddOutlinedIcon fontSize="small" />}
                        onClick={openUserLimit}
                      >
                        User limit
                      </Button>
                    )}
                  </Stack>
                  <LimitBar
                    label={
                      extraUsers > 0 && baseMaxUsers !== null && baseMaxUsers !== undefined
                        ? `Users (${baseMaxUsers} plan + ${extraUsers} extra)`
                        : 'Users'
                    }
                    used={usage.users_used ?? 0}
                    limit={effectiveMaxUsers}
                  />
                  <LimitBar label="Products / items" used={usage.products_used ?? 0} limit={planDetail.limits?.max_products} />
                </Stack>
              </AppCard>
            )
          )}

          {canManage ? (
            <AppCard padding={0}>
              <ListRow
                title="Change plan"
                subtitle="Plan and expiry date in one save"
                showChevron
                onClick={openChangePlan}
              />
              {!isSpeak && (
                <ListRow
                  title="Manage user limit"
                  subtitle={
                    effectiveMaxUsers === null
                      ? 'Unlimited users on current plan'
                      : extraUsers > 0
                        ? `${effectiveMaxUsers} total (${baseMaxUsers} plan + ${extraUsers} extra)`
                        : `${effectiveMaxUsers} user(s) included — add extra seats`
                  }
                  showChevron
                  onClick={openUserLimit}
                />
              )}
              <ListRow
                title={isTrialSub ? 'Extend trial' : 'Extend'}
                subtitle={isTrialSub ? 'Add extra trial days' : 'Add days to the current plan'}
                showChevron
                onClick={openExtend}
              />
              <ListRow
                title={suspended ? 'Reactivate account' : 'Suspend account'}
                subtitle={
                  suspended
                    ? isSpeak
                      ? 'Restore learner sign-in access'
                      : 'Restore company access'
                    : isSpeak
                      ? 'Disable learner sign-in access'
                      : 'Block writes in the product'
                }
                badge={
                  <StatusBadge
                    tone={suspended ? 'green' : 'red'}
                    label={suspended ? 'Reactivate' : 'Suspend'}
                  />
                }
                divider={false}
                onClick={() => void (suspended ? handleReactivate() : handleSuspend())}
              />
            </AppCard>
          ) : (
            <Alert severity="info">Read-only access — billing actions require Admin permissions.</Alert>
          )}
        </Stack>
      )}

      {/* COMPANY USERS / SPEAK ACCESS */}
      {tab === 'users' && (
        <Stack spacing={2}>
          {!isSpeak && (
            <AppCard>
              <Stack spacing={1.5}>
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  justifyContent="space-between"
                  alignItems={{ xs: 'stretch', sm: 'center' }}
                  spacing={1.25}
                >
                  <Stack spacing={0.25}>
                    <Typography variant="subtitle2">Company user limit</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {effectiveMaxUsers === null
                        ? `${usage.users_used ?? companyUsers.length} active/invited · Unlimited`
                        : extraUsers > 0
                          ? `${usage.users_used ?? companyUsers.length} of ${effectiveMaxUsers} used (${baseMaxUsers} plan + ${extraUsers} extra)`
                          : `${usage.users_used ?? companyUsers.length} of ${effectiveMaxUsers} used (${planDetail?.name || sub?.plan_code || 'Plan'} limit)`}
                    </Typography>
                  </Stack>
                  {canManage && (
                    <Button
                      variant="contained"
                      size="small"
                      startIcon={<GroupAddOutlinedIcon fontSize="small" />}
                      onClick={openUserLimit}
                    >
                      Increase users
                    </Button>
                  )}
                </Stack>
                <LimitBar
                  label="Seats used"
                  used={usage.users_used ?? companyUsers.length}
                  limit={effectiveMaxUsers}
                />
              </Stack>
            </AppCard>
          )}

          {companyUsers.length === 0 ? (
            <EmptyStateView
              title={isSpeak ? 'No access record synced yet' : 'No ERP users yet'}
              description={canManage ? 'Tap Refresh in the top bar to pull users live.' : undefined}
            />
          ) : (
            <AppCard padding={0}>
              {companyUsers.map((member, idx) => (
                <ListRow
                  key={member.id}
                  title={member.full_name || member.email}
                  subtitle={`${member.email} · ${member.is_account_owner ? 'Owner' : prettyStatus(member.role)}`}
                  badge={
                    <StatusBadge
                      status={member.is_active ? 'active' : 'inactive'}
                      label={member.is_active ? 'Active' : 'Inactive'}
                    />
                  }
                  divider={idx < companyUsers.length - 1}
                  trailingAction={
                    canManage ? (
                      <IconButton
                        aria-label={`Actions for ${member.email}`}
                        disabled={busy}
                        onClick={(e) => {
                          setUserMenuAnchor(e.currentTarget);
                          setUserMenuTarget(member);
                        }}
                      >
                        <MoreVertOutlinedIcon fontSize="small" />
                      </IconButton>
                    ) : undefined
                  }
                />
              ))}
            </AppCard>
          )}
        </Stack>
      )}

      {/* ACTIVITY LOG */}
      {tab === 'activity' && (
        <Stack spacing={2}>
          {activity.length === 0 ? (
            <EmptyStateView title="No recent activity" description="Changes for this company appear here." />
          ) : (
            <AppCard padding={0}>
              {activity.map((entry, idx) => (
                <ListRow
                  key={entry.id}
                  title={prettyStatus(entry.action.replace(/\./g, ' '))}
                  subtitle={`${entry.actor_email || 'System'} · ${formatRelative(entry.created_at)}`}
                  showChevron
                  divider={idx < activity.length - 1}
                  onClick={() => setSelectedActivity(entry)}
                />
              ))}
            </AppCard>
          )}
        </Stack>
      )}

      {/* Top overflow menu */}
      <Menu
        anchorEl={topMenuAnchor}
        open={Boolean(topMenuAnchor)}
        onClose={() => setTopMenuAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem
          onClick={() => {
            setTopMenuAnchor(null);
            setSheetError(null);
            setEditOpen(true);
          }}
        >
          <ListItemIcon><EditOutlinedIcon fontSize="small" /></ListItemIcon>
          <ListItemText>{isSpeak ? 'Edit user' : 'Edit company'}</ListItemText>
        </MenuItem>
        <MenuItem
          onClick={() => {
            setTopMenuAnchor(null);
            openChangePlan();
          }}
        >
          <ListItemIcon><SwapHorizOutlinedIcon fontSize="small" /></ListItemIcon>
          <ListItemText>Change plan</ListItemText>
        </MenuItem>
        <MenuItem
          onClick={() => {
            setTopMenuAnchor(null);
            openExtend();
          }}
        >
          <ListItemIcon><UpdateOutlinedIcon fontSize="small" /></ListItemIcon>
          <ListItemText>{isTrialSub ? 'Extend trial' : 'Extend'}</ListItemText>
        </MenuItem>
        {!isSpeak && (
          <MenuItem
            onClick={() => {
              setTopMenuAnchor(null);
              openUserLimit();
            }}
          >
            <ListItemIcon><GroupAddOutlinedIcon fontSize="small" /></ListItemIcon>
            <ListItemText>Manage user limit</ListItemText>
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            setTopMenuAnchor(null);
            void (suspended ? handleReactivate() : handleSuspend());
          }}
        >
          <ListItemIcon>
            {suspended ? (
              <CheckCircleOutlineOutlinedIcon fontSize="small" color="success" />
            ) : (
              <BlockOutlinedIcon fontSize="small" color="error" />
            )}
          </ListItemIcon>
          <ListItemText primaryTypographyProps={{ color: suspended ? 'success.main' : 'error.main' }}>
            {suspended ? 'Reactivate account' : 'Suspend account'}
          </ListItemText>
        </MenuItem>
      </Menu>

      {/* Per-user overflow menu */}
      <Menu
        anchorEl={userMenuAnchor}
        open={Boolean(userMenuAnchor)}
        onClose={() => setUserMenuAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem
          onClick={() => {
            if (!userMenuTarget) return;
            setResetUser(userMenuTarget);
            setNewPassword('');
            setSheetError(null);
            setUserMenuAnchor(null);
          }}
        >
          <ListItemIcon><VpnKeyOutlinedIcon fontSize="small" /></ListItemIcon>
          <ListItemText>Reset password</ListItemText>
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (!userMenuTarget) return;
            const target = userMenuTarget;
            setUserMenuAnchor(null);
            void handleSetUserActive(target);
          }}
        >
          <ListItemIcon>
            {userMenuTarget?.is_active ? (
              <BlockOutlinedIcon fontSize="small" color="error" />
            ) : (
              <CheckCircleOutlineOutlinedIcon fontSize="small" color="success" />
            )}
          </ListItemIcon>
          <ListItemText primaryTypographyProps={{ color: userMenuTarget?.is_active ? 'error.main' : 'success.main' }}>
            {userMenuTarget?.is_active ? 'Deactivate user' : 'Activate user'}
          </ListItemText>
        </MenuItem>
      </Menu>

      {/* Full business profile BottomSheet */}
      <BottomSheet
        open={profileSheetOpen}
        onClose={() => setProfileSheetOpen(false)}
        title="Business profile"
        subtitle={tenant.name}
      >
        <Stack spacing={1.5}>
          <ProfileRow label="Company" value={tenant.name} />
          <ProfileRow label="External ID" value={`#${tenant.external_id}`} />
          <ProfileRow label="Owner" value={tenant.owner_name || '—'} />
          <ProfileRow label="Owner email" value={tenant.owner_email || '—'} />
          <ProfileRow label="Owner phone" value={tenant.owner_phone || '—'} />
          <ProfileRow label="Company phone" value={tenant.phone || '—'} />
          <ProfileRow label="Address" value={tenant.address || '—'} />
          <ProfileRow label="Tax number" value={tenant.tax_number || '—'} />
          <ProfileRow label="State / Country" value={[tenant.state, tenant.country_code].filter(Boolean).join(', ') || '—'} />
          <ProfileRow label="Currency" value={tenant.currency_code || '—'} />
          <ProfileRow label="Industry" value={tenant.industry_profile || tenant.industry_profile_code || '—'} />
          <ProfileRow label="Subtype" value={tenant.industry_subtype || '—'} />
          <ProfileRow label="Onboarded" value={tenant.is_onboarded ? 'Yes' : 'No'} />
          <ProfileRow label="Signed up" value={formatDateTime(tenant.external_created_at || tenant.created_at)} />
        </Stack>
      </BottomSheet>

      {/* Edit Company / Speak User BottomSheet with Sticky Save/Cancel */}
      <BottomSheet
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={isSpeak ? 'Edit user' : 'Edit company'}
        subtitle={scopeLabel}
        footer={
          <>
            <Button variant="outlined" onClick={() => setEditOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="edit-company-form" variant="contained" disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </>
        }
      >
        <form id="edit-company-form" onSubmit={handleEditSave}>
          {isSpeak ? (
            <Stack spacing={2}>
              {sheetError && <Alert severity="error">{sheetError}</Alert>}
              <FormField
                label="Full name"
                value={speakEditForm.full_name}
                onChange={(e) => setSpeakEditForm({ ...speakEditForm, full_name: e.target.value })}
              />
              <FormField
                label="Email"
                type="email"
                inputMode="email"
                value={speakEditForm.email}
                onChange={(e) => setSpeakEditForm({ ...speakEditForm, email: e.target.value })}
                required
              />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <FormField
                  select
                  label="Native language"
                  value={speakEditForm.native_language}
                  onChange={(e) =>
                    setSpeakEditForm({ ...speakEditForm, native_language: e.target.value })
                  }
                >
                  {SPEAK_LANGUAGES.map((lang) => (
                    <MenuItem key={lang.value} value={lang.value}>
                      {lang.label}
                    </MenuItem>
                  ))}
                </FormField>
                <FormField
                  select
                  label="Language level"
                  value={speakEditForm.preferred_language_level}
                  onChange={(e) =>
                    setSpeakEditForm({ ...speakEditForm, preferred_language_level: e.target.value })
                  }
                >
                  {SPEAK_LEVELS.map((lvl) => (
                    <MenuItem key={lvl.value} value={lvl.value}>
                      {lvl.label}
                    </MenuItem>
                  ))}
                </FormField>
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <FormField
                  label="Country code (ISO)"
                  value={speakEditForm.country}
                  onChange={(e) =>
                    setSpeakEditForm({ ...speakEditForm, country: e.target.value.toUpperCase().slice(0, 2) })
                  }
                  placeholder="IN"
                  helperText="Determines INR vs USD pricing"
                />
                <FormField
                  label="Daily goal (minutes)"
                  type="number"
                  inputMode="numeric"
                  value={speakEditForm.daily_goal_minutes}
                  onChange={(e) =>
                    setSpeakEditForm({ ...speakEditForm, daily_goal_minutes: e.target.value })
                  }
                  slotProps={{ htmlInput: { min: 5, max: 180 } }}
                  helperText="Between 5 and 180"
                />
              </Stack>
              <FormControlLabel
                control={
                  <Switch
                    checked={speakEditForm.onboarding_completed}
                    onChange={(e) =>
                      setSpeakEditForm({ ...speakEditForm, onboarding_completed: e.target.checked })
                    }
                  />
                }
                label="Onboarding completed"
                sx={{ minHeight: 44 }}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={speakEditForm.is_active}
                    onChange={(e) =>
                      setSpeakEditForm({ ...speakEditForm, is_active: e.target.checked })
                    }
                  />
                }
                label="Account active (can sign in)"
                sx={{ minHeight: 44 }}
              />
            </Stack>
          ) : (
            <Stack spacing={2}>
              {sheetError && <Alert severity="error">{sheetError}</Alert>}
              <FormField label="Company name" value={editForm.name || ''} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} required />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <FormField label="Company phone" type="tel" inputMode="tel" value={editForm.phone || ''} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} />
                <FormField label="Tax number" value={editForm.tax_number || ''} onChange={(e) => setEditForm({ ...editForm, tax_number: e.target.value })} />
              </Stack>
              <FormField label="Address" value={editForm.address || ''} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} multiline minRows={2} />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <FormField label="State" value={editForm.state || ''} onChange={(e) => setEditForm({ ...editForm, state: e.target.value })} />
                <FormField label="Country code" value={editForm.country_code || ''} onChange={(e) => setEditForm({ ...editForm, country_code: e.target.value })} />
                <FormField label="Currency" value={editForm.currency_code || ''} onChange={(e) => setEditForm({ ...editForm, currency_code: e.target.value })} />
              </Stack>
              <FormField label="Owner name" value={editForm.owner_name || ''} onChange={(e) => setEditForm({ ...editForm, owner_name: e.target.value })} />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <FormField label="Owner email" type="email" inputMode="email" value={editForm.owner_email || ''} onChange={(e) => setEditForm({ ...editForm, owner_email: e.target.value })} />
                <FormField label="Owner phone" type="tel" inputMode="tel" value={editForm.owner_phone || ''} onChange={(e) => setEditForm({ ...editForm, owner_phone: e.target.value })} />
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <FormField label="Industry code" value={editForm.industry_profile_code || ''} onChange={(e) => setEditForm({ ...editForm, industry_profile_code: e.target.value })} />
                <FormField label="Industry subtype" value={editForm.industry_subtype || ''} onChange={(e) => setEditForm({ ...editForm, industry_subtype: e.target.value })} />
              </Stack>
            </Stack>
          )}
        </form>
      </BottomSheet>

      {/* Change Plan BottomSheet: large plan options + native expiry picker + shortcuts */}
      <BottomSheet
        open={planSheetOpen}
        onClose={() => {
          if (!busy) setPlanSheetOpen(false);
        }}
        title="Change plan"
        subtitle={`${tenant.name} · ${scopeLabel}`}
        footer={
          <>
            <Button variant="outlined" onClick={() => setPlanSheetOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={() => void submitChangePlan()}
              disabled={busy || !selectedPlan || !!expiryError}
            >
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </>
        }
      >
        <Stack spacing={2}>
          {sheetError && <Alert severity="error">{sheetError}</Alert>}

          <Stack spacing={1}>
            <Typography variant="subtitle2">Plan</Typography>
            {planOptions.map((p) => {
              const selected = selectedPlan === p.code;
              return (
                <ButtonBase
                  key={p.code}
                  disabled={busy}
                  onClick={() => setSelectedPlan(p.code)}
                  sx={{
                    display: 'flex',
                    width: '100%',
                    textAlign: 'left',
                    border: '2px solid',
                    borderColor: selected ? 'primary.main' : 'divider',
                    borderRadius: 2,
                    p: 1.75,
                    bgcolor: selected ? 'action.selected' : 'transparent',
                  }}
                >
                  <Stack spacing={0.25} sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                      <Typography variant="subtitle1">{p.name}</Typography>
                      {p.isCurrent && <Chip size="small" variant="outlined" label="Current" />}
                    </Stack>
                    <Typography variant="caption" color="text.secondary">
                      {p.caption}
                    </Typography>
                  </Stack>
                  {selected ? (
                    <CheckCircleOutlineOutlinedIcon color="primary" />
                  ) : (
                    <RadioButtonUncheckedOutlinedIcon color="action" />
                  )}
                </ButtonBase>
              );
            })}
            {plans.length === 0 && (
              <Typography variant="body2" color="text.secondary">
                No plans available — sync the server first.
              </Typography>
            )}
          </Stack>

          <Stack spacing={1}>
            <Typography variant="subtitle2">Expiry date</Typography>
            <FormField
              type="date"
              label="Expires on"
              value={planExpiryDate}
              onChange={(e) => setPlanExpiryDate(e.target.value)}
              disabled={busy}
              slotProps={{ inputLabel: { shrink: true } }}
              error={!!expiryError}
              helperText={expiryError || ' '}
            />
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {[
                { label: '+7 days', days: 7 },
                { label: '+30 days', days: 30 },
                { label: '+90 days', days: 90 },
              ].map((s) => (
                <Chip
                  key={s.label}
                  label={s.label}
                  clickable
                  disabled={busy}
                  onClick={() => applyExpiryShortcut(s.days)}
                  sx={{ minHeight: { xs: 40, sm: 32 }, fontSize: '0.8125rem' }}
                />
              ))}
              <Chip
                label="+1 year"
                clickable
                disabled={busy}
                onClick={() => setPlanExpiryDate(addMonthsISO(futureExpiryBase(), 12))}
                sx={{ minHeight: { xs: 40, sm: 32 }, fontSize: '0.8125rem' }}
              />
            </Stack>
            <Typography variant="caption" color="text.secondary">
              Shortcuts count from the current expiry if it is still in the future, otherwise from today.
            </Typography>
          </Stack>

          {expiryDateOf(tenant.subscription) && (
            <Typography variant="caption" color="text.secondary">
              Current: {tenant.subscription?.plan?.name || tenant.subscription?.plan_code || 'No plan'} until{' '}
              {formatDate(expiryDateOf(tenant.subscription))}
            </Typography>
          )}
        </Stack>
      </BottomSheet>

      {/* Extend trial / Extend paid plan BottomSheet (quick days + custom) */}
      <BottomSheet
        open={extendSheetOpen}
        onClose={() => {
          if (!busy) setExtendSheetOpen(false);
        }}
        title={isTrialSub ? 'Extend trial' : 'Extend'}
        subtitle={`${tenant.name} · ${scopeLabel}`}
        footer={
          <>
            <Button variant="outlined" onClick={() => setExtendSheetOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={() => void submitExtend()}
              disabled={busy || !extNewEnd}
            >
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </>
        }
      >
        <Stack spacing={2}>
          {sheetError && <Alert severity="error">{sheetError}</Alert>}
          <Stack spacing={0.75}>
            <Typography variant="body2">
              Current end: <strong>{formatDate(extCurrentEnd || null)}</strong>
              {daysLeftLabel(tenant.subscription) ? ` · ${daysLeftLabel(tenant.subscription)}` : ''}
            </Typography>
            <Typography variant="body2">
              New end: <strong>{extNewEnd ? formatDate(extNewEnd) : '—'}</strong>
              {extNewEnd ? ` (+${extendDays} day${extendDays === '1' ? '' : 's'})` : ''}
            </Typography>
          </Stack>
          <Stack spacing={1}>
            <Typography variant="subtitle2">Add days</Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {[3, 5, 7, 14].map((d) => {
                const active = extendDays === String(d);
                return (
                  <Chip
                    key={d}
                    label={`+${d} days`}
                    clickable
                    disabled={busy}
                    onClick={() => setExtendDays(String(d))}
                    color={active ? 'primary' : 'default'}
                    variant={active ? 'filled' : 'outlined'}
                    sx={{ minHeight: { xs: 40, sm: 32 }, fontSize: '0.8125rem' }}
                  />
                );
              })}
            </Stack>
            <FormField
              label="Custom days"
              type="number"
              inputMode="numeric"
              value={extendDays}
              onChange={(e) => setExtendDays(e.target.value)}
              disabled={busy}
              slotProps={{ htmlInput: { min: 1, max: 365 } }}
              helperText="Between 1 and 365 days. Counts from the current end date if it is still in the future, otherwise from today."
            />
          </Stack>
        </Stack>
      </BottomSheet>

      {/* Manage User Limit / Extra Users BottomSheet */}
      <BottomSheet
        open={userLimitSheetOpen}
        onClose={() => {
          if (!busy) setUserLimitSheetOpen(false);
        }}
        title="Manage user limit"
        subtitle={`${tenant.name} · ${scopeLabel}`}
        footer={
          <>
            <Button variant="outlined" onClick={() => setUserLimitSheetOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={() => void submitUserLimit()}
              disabled={busy || !extraUsersValid}
            >
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </>
        }
      >
        <Stack spacing={2}>
          {sheetError && <Alert severity="error">{sheetError}</Alert>}
          <Stack spacing={0.75}>
            <Typography variant="body2">
              Plan base limit:{' '}
              <strong>
                {baseMaxUsers === null || baseMaxUsers === undefined
                  ? 'Unlimited'
                  : `${baseMaxUsers} user${baseMaxUsers === 1 ? '' : 's'}`}
              </strong>{' '}
              ({planDetail?.name || sub?.plan_code || 'No plan'})
            </Typography>
            <Typography variant="body2">
              Currently used:{' '}
              <strong>{usage.users_used ?? companyUsers.length}</strong>
              {effectiveMaxUsers !== null ? ` of ${effectiveMaxUsers} total` : ''}
            </Typography>
            <Typography variant="body2">
              New limit:{' '}
              <strong>
                {baseMaxUsers === null || baseMaxUsers === undefined
                  ? 'Unlimited'
                  : previewTotalUsers !== null
                    ? `${previewTotalUsers} user${previewTotalUsers === 1 ? '' : 's'} (${baseMaxUsers} + ${extraUsersNum} extra)`
                    : '—'}
              </strong>
            </Typography>
          </Stack>

          <Stack spacing={1}>
            <Typography variant="subtitle2">Quick add extra seats</Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {[1, 2, 5, 10].map((add) => (
                <Chip
                  key={add}
                  label={`+${add}`}
                  clickable
                  disabled={busy}
                  onClick={() => {
                    const cur = Number.isInteger(extraUsersNum) && extraUsersNum >= 0 ? extraUsersNum : 0;
                    setExtraUsersInput(String(Math.min(1000, cur + add)));
                  }}
                  variant="outlined"
                  sx={{ minHeight: { xs: 40, sm: 32 }, fontSize: '0.8125rem' }}
                />
              ))}
              {extraUsers > 0 && (
                <Chip
                  label="Reset to 0"
                  clickable
                  disabled={busy}
                  onClick={() => setExtraUsersInput('0')}
                  color="default"
                  variant="outlined"
                  sx={{ minHeight: { xs: 40, sm: 32 }, fontSize: '0.8125rem' }}
                />
              )}
            </Stack>
            <FormField
              label="Extra user seats"
              type="number"
              inputMode="numeric"
              value={extraUsersInput}
              onChange={(e) => setExtraUsersInput(e.target.value)}
              disabled={busy}
              error={extraUsersInput !== '' && !extraUsersValid}
              slotProps={{ htmlInput: { min: 0, max: 1000, step: 1 } }}
              helperText="Additional paid seats added on top of the plan limit (kept when changing plans)."
            />
            <FormField
              label="Notes (optional)"
              placeholder="e.g. Paid for 2 extra user seats"
              value={extraUsersNotes}
              onChange={(e) => setExtraUsersNotes(e.target.value)}
              disabled={busy}
              multiline
              minRows={2}
            />
          </Stack>
        </Stack>
      </BottomSheet>

      {/* Reset Password BottomSheet */}
      <BottomSheet
        open={Boolean(resetUser)}
        onClose={() => setResetUser(null)}
        title="Reset password"
        subtitle={resetUser?.email}
        footer={
          <>
            <Button variant="outlined" onClick={() => setResetUser(null)} disabled={busy}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="reset-user-pw-form"
              variant="contained"
              color="error"
              disabled={busy || newPassword.length < 8}
            >
              {busy ? 'Updating…' : 'Reset'}
            </Button>
          </>
        }
      >
        <form id="reset-user-pw-form" onSubmit={handleResetPassword}>
          <Stack spacing={2}>
            {sheetError && <Alert severity="error">{sheetError}</Alert>}
            <FormField
              label="New password (8+ characters)"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </Stack>
        </form>
      </BottomSheet>

      {/* Activity detail BottomSheet */}
      <BottomSheet
        open={Boolean(selectedActivity)}
        onClose={() => setSelectedActivity(null)}
        title={selectedActivity ? prettyStatus(selectedActivity.action.replace(/\./g, ' ')) : 'Activity'}
        subtitle={selectedActivity ? formatDateTime(selectedActivity.created_at) : undefined}
      >
        {selectedActivity && (
          <Stack spacing={1.5}>
            <ProfileRow label="Actor" value={selectedActivity.actor_email || 'System'} />
            <ProfileRow label="Action" value={selectedActivity.action} />
            <ProfileRow label="Time" value={formatDateTime(selectedActivity.created_at)} />
            <ActivityDiff before={selectedActivity.before} after={selectedActivity.after} />
          </Stack>
        )}
      </BottomSheet>
    </Stack>
  );
}

function LimitBar({ label, used, limit }: { label: string; used: number; limit?: number | null }) {
  const unlimited = limit === null || limit === undefined;
  const percent = unlimited ? 0 : Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  return (
    <Stack spacing={0.5}>
      <Stack direction="row" spacing={1} alignItems="center">
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
          {label}
        </Typography>
        <Typography variant="body2" fontWeight={600}>
          {unlimited ? `${used} / Unlimited` : `${used} / ${limit}`}
        </Typography>
      </Stack>
      {!unlimited && (
        <LinearProgress
          variant="determinate"
          value={percent}
          color={percent >= 90 ? 'error' : percent >= 75 ? 'warning' : 'primary'}
          sx={{ height: 6, borderRadius: 3 }}
        />
      )}
    </Stack>
  );
}

/** Friendly old → new diff for audit entries (plan, expiry, status, name). */
function ActivityDiff({
  before,
  after,
}: {
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}) {
  const fmtDateVal = (v: unknown) => (v ? formatDate(String(v)) : '—');
  const rows: Array<{ label: string; value: string }> = [];
  const oldPlan = before?.plan_name || before?.plan_code || '';
  const newPlan = after?.plan_name || after?.plan_code || '';
  if (oldPlan || newPlan) {
    if (String(oldPlan) !== String(newPlan)) rows.push({ label: 'Plan', value: `${oldPlan || '—'} → ${newPlan || '—'}` });
  }
  if ((before?.renewal_date || '') !== (after?.renewal_date || '')) {
    rows.push({ label: 'Expiry', value: `${fmtDateVal(before?.renewal_date)} → ${fmtDateVal(after?.renewal_date)}` });
  }
  if ((before?.trial_end || '') !== (after?.trial_end || '')) {
    rows.push({ label: 'Trial ends', value: `${fmtDateVal(before?.trial_end)} → ${fmtDateVal(after?.trial_end)}` });
  }
  if ((before?.status || '') !== (after?.status || '')) {
    rows.push({ label: 'Status', value: `${prettyStatus(String(before?.status || ''))} → ${prettyStatus(String(after?.status || ''))}` });
  }
  if ((before?.name || '') !== (after?.name || '')) {
    rows.push({ label: 'Company', value: `${String(before?.name || '—')} → ${String(after?.name || '—')}` });
  }
  if (before?.extra_users !== undefined || after?.extra_users !== undefined) {
    if (Number(before?.extra_users ?? 0) !== Number(after?.extra_users ?? 0)) {
      rows.push({
        label: 'Extra users',
        value: `+${Number(before?.extra_users ?? 0)} → +${Number(after?.extra_users ?? 0)}`,
      });
    }
  }
  if (!rows.length) return null;
  return (
    <Stack spacing={1}>
      <Divider />
      {rows.map((row) => (
        <ProfileRow key={row.label} label={row.label} value={row.value} />
      ))}
    </Stack>
  );
}

function ProfileRow({ label, value }: { label: string; value: string }) {
  return (
    <Stack direction="row" justifyContent="space-between" spacing={2} alignItems="baseline">
      <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>
        {label}
      </Typography>
      <Typography variant="body2" fontWeight={500} sx={{ textAlign: 'right', overflowWrap: 'anywhere' }}>
        {value}
      </Typography>
    </Stack>
  );
}
