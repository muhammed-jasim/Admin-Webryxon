import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Chip,
  IconButton,
  InputAdornment,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import MoreVertOutlinedIcon from '@mui/icons-material/MoreVertOutlined';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import SyncOutlinedIcon from '@mui/icons-material/SyncOutlined';
import { type GridColDef, type GridPaginationModel, type GridSortModel } from '@mui/x-data-grid';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { showSnackbar } from '../../app/uiSlice';
import api, { extractErrorMessage } from '../../services/api';
import { useTopBar } from '../../components/layout/TopBarContext';
import { EnvTag, ListRow, StatusBadge } from '../../components/ui';
import { useConfirm } from '../../components/common/ConfirmDialog';
import ResponsiveDataGrid from '../../components/common/ResponsiveDataGrid';
import { formatDate } from '../../utils/format';
import { expiryDateOf, getExpiryKind } from '../../utils/expiry';
import { getShortEnvLabel } from '../../utils/products';
import type { Paginated, Plan, Product, Subscription, Tenant } from '../../types/api';

const EXPIRY_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'expiring', label: 'Expiring' },
  { value: 'expired', label: 'Expired' },
];

export default function UsersPage() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const user = useSelector((state: RootState) => state.auth.user);
  const productSlug = useSelector((state: RootState) => state.ui.productSlug);
  const canManage = user?.role === 'super_admin' || user?.role === 'admin';

  const [rows, setRows] = useState<Tenant[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [rowCount, setRowCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [expiry, setExpiry] = useState('');
  const [planCode, setPlanCode] = useState('');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [paginationModel, setPaginationModel] = useState<GridPaginationModel>({ page: 0, pageSize: 25 });
  const [sortModel, setSortModel] = useState<GridSortModel>([{ field: 'external_created_at', sort: 'desc' }]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => setSearch(searchInput.trim()), 400);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [searchInput]);

  useEffect(() => {
    setPaginationModel((prev) => (prev.page === 0 ? prev : { ...prev, page: 0 }));
    setSelectedIds([]);
  }, [search, expiry, planCode, productSlug]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [plansRes, prodsRes] = await Promise.all([
          api.get<Paginated<Plan>>('/plans/', {
            params: { page_size: 100, ...(productSlug !== 'all' ? { product: productSlug } : {}) },
          }),
          api.get<Paginated<Product>>('/products/', { params: { page_size: 100 } }),
        ]);
        if (!cancelled) {
          setPlans(plansRes.data.results ?? []);
          setProducts(prodsRes.data.results ?? []);
        }
      } catch {
        if (!cancelled) setPlans([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [productSlug]);

  const ordering = useMemo(() => {
    const sort = sortModel[0];
    if (!sort) return '-external_created_at';
    return sort.sort === 'asc' ? sort.field : `-${sort.field}`;
  }, [sortModel]);

  const filterParams = useMemo(
    () => ({
      ...(productSlug !== 'all' ? { product: productSlug } : {}),
      ...(search ? { search } : {}),
      ...(expiry ? { expiry } : {}),
      ...(planCode ? { plan: planCode } : {}),
    }),
    [productSlug, search, expiry, planCode]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<Paginated<Tenant>>('/tenants/', {
        params: {
          ...filterParams,
          ordering,
          page: paginationModel.page + 1,
          page_size: paginationModel.pageSize,
        },
      });
      setRows(res.data.results ?? []);
      setRowCount(res.data.count ?? 0);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load companies.'));
    } finally {
      setLoading(false);
    }
  }, [filterParams, ordering, paginationModel]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    try {
      const slugs =
        productSlug !== 'all'
          ? [productSlug]
          : products.filter((p) => p.status === 'active').map((p) => p.slug);
      if (!slugs.length) {
        dispatch(showSnackbar({ message: 'No active server to sync.', severity: 'warning' }));
        return;
      }
      let tenants = 0;
      for (const slug of slugs) {
        const res = await api.post(`/products/${slug}/sync/`, {});
        tenants += (res.data as { sync?: { tenants_upserted?: number } }).sync?.tenants_upserted ?? 0;
      }
      dispatch(showSnackbar({ message: `Synced ${tenants} company(s).`, severity: 'success' }));
      await load();
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Sync failed.'), severity: 'error' }));
    } finally {
      setSyncing(false);
    }
  }, [productSlug, products, dispatch, load]);

  const handleExport = useCallback(async () => {
    try {
      const res = await api.get('/tenants/export/', { params: filterParams, responseType: 'blob' });
      const url = URL.createObjectURL(res.data as Blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'webryxon-tenants.csv';
      link.click();
      URL.revokeObjectURL(url);
      dispatch(showSnackbar({ message: 'CSV downloaded.', severity: 'success' }));
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Export failed.'), severity: 'error' }));
    }
  }, [filterParams, dispatch]);

  const topRightAction = useMemo(
    () => (
      <IconButton aria-label="Companies menu" onClick={(e) => setMenuAnchor(e.currentTarget)}>
        <MoreVertOutlinedIcon />
      </IconButton>
    ),
    []
  );

  useTopBar({
    title: 'Companies',
    subtitle: `${rowCount} total`,
    rightAction: topRightAction,
  });

  const serverBySlug = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.slug, p);
    return map;
  }, [products]);

  const columns = useMemo<GridColDef<Tenant>[]>(
    () => [
      {
        field: 'name',
        headerName: 'Company',
        flex: 1.4,
        minWidth: 180,
        renderCell: (params) => (
          <Stack spacing={0} sx={{ py: 0.75 }}>
            <Typography variant="body2" fontWeight={600} noWrap>{params.row.name}</Typography>
            <Typography variant="caption" color="text.secondary" noWrap>{params.row.owner_email || params.row.owner_name || '—'}</Typography>
          </Stack>
        ),
      },
      { field: 'product_name', headerName: 'Server', minWidth: 140 },
      {
        field: 'plan',
        headerName: 'Plan',
        minWidth: 120,
        sortable: false,
        valueGetter: (_v, row) => row.subscription?.plan?.name || row.subscription?.plan_code || '—',
        renderCell: (params) => (
          <Chip
            size="small"
            variant="outlined"
            label={params.row.subscription?.plan?.name || params.row.subscription?.plan_code || 'No plan'}
          />
        ),
      },
      {
        field: 'expiry',
        headerName: 'Expiry',
        minWidth: 150,
        sortable: false,
        renderCell: (params) => (
          <Stack spacing={0.25} sx={{ py: 0.5 }}>
            <ExpiryBadge sub={params.row.subscription} />
            <Typography variant="caption" color="text.secondary" noWrap>
              {daysLeftLabel(params.row.subscription) || formatDate(expiryDateOf(params.row.subscription))}
            </Typography>
          </Stack>
        ),
      },
      {
        field: 'external_created_at',
        headerName: 'Signed up',
        minWidth: 130,
        valueGetter: (_v, row) => formatDate(row.external_created_at || row.created_at),
      },
    ],
    []
  );

  const handleBulk = async (action: 'suspend' | 'reactivate') => {
    if (!selectedIds.length) return;
    const scopeNames = Array.from(
      new Set(rows.filter((r) => selectedIds.includes(r.id)).map((r) => r.product_name))
    ).join(', ');
    const ok = await confirm({
      title:
        action === 'suspend'
          ? `Suspend ${selectedIds.length} company(s)?`
          : `Reactivate ${selectedIds.length} company(s)?`,
      scope: scopeNames || 'Selected companies',
      message:
        action === 'suspend'
          ? 'Each selected company will be suspended immediately in its product server.'
          : 'Each selected company will be reactivated in its product server.',
      confirmLabel: action === 'suspend' ? 'Suspend' : 'Reactivate',
      destructive: action === 'suspend',
    });
    if (!ok) return;
    setBulkBusy(true);
    try {
      const res = await api.post('/tenants/bulk/', { ids: selectedIds, action, params: {} });
      const results = (res.data as { results?: Array<{ ok: boolean }> }).results ?? [];
      const failed = results.filter((r) => !r.ok).length;
      dispatch(
        showSnackbar({
          message: failed ? `Done with ${failed} failure(s).` : `${results.length} company(s) updated.`,
          severity: failed ? 'warning' : 'success',
        })
      );
      setSelectedIds([]);
      await load();
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Bulk action failed.'), severity: 'error' }));
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
        <TextField
          placeholder="Search company, owner, email…"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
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
        <TextField select label="Plan" value={planCode} onChange={(e) => setPlanCode(e.target.value)} sx={{ flex: { md: '0 1 240px' } }}>
          <MenuItem value="">All plans</MenuItem>
          {plans.map((plan) => (
            <MenuItem key={plan.id} value={plan.code}>{plan.name}</MenuItem>
          ))}
        </TextField>
      </Stack>

      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap role="tablist" aria-label="Filter by expiry">
        {EXPIRY_OPTIONS.map((opt) => {
          const selected = expiry === opt.value;
          return (
            <Chip
              key={opt.value || 'all'}
              label={opt.label}
              clickable
              onClick={() => setExpiry(opt.value)}
              color={selected ? 'primary' : 'default'}
              variant={selected ? 'filled' : 'outlined'}
              sx={{ minHeight: { xs: 36, sm: 28 }, fontSize: '0.8125rem' }}
            />
          );
        })}
      </Stack>

      {canManage && selectedIds.length > 0 && (
        <Paper
          variant="outlined"
          sx={{
            p: 1.5,
            borderRadius: '14px',
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            position: 'sticky',
            top: 'calc(64px + var(--safe-area-top))',
            zIndex: 5,
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="body2" fontWeight={600} sx={{ color: 'inherit', mr: 'auto' }}>
              {selectedIds.length} selected
            </Typography>
            <Button size="small" variant="contained" color="inherit" sx={{ color: 'error.main' }} disabled={bulkBusy} onClick={() => void handleBulk('suspend')}>
              Suspend
            </Button>
            <Button size="small" variant="outlined" sx={{ color: '#fff', borderColor: 'rgba(255,255,255,0.6)' }} disabled={bulkBusy} onClick={() => void handleBulk('reactivate')}>
              Reactivate
            </Button>
            <Button size="small" sx={{ color: '#fff' }} disabled={bulkBusy} onClick={() => setSelectedIds([])}>
              Clear
            </Button>
          </Stack>
        </Paper>
      )}

      <ResponsiveDataGrid<Tenant>
        columns={columns}
        rows={rows}
        loading={loading}
        error={rows.length ? null : error}
        onRetry={() => void load()}
        rowCount={rowCount}
        paginationModel={paginationModel}
        onPaginationModelChange={setPaginationModel}
        sortModel={sortModel}
        onSortModelChange={setSortModel}
        onRowClick={(row) => navigate(`/users/${row.id}`)}
        checkboxSelection={canManage}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        emptyTitle="No companies yet"
        emptyDescription="Sync a product server to pull companies."
        renderMobileCard={(row) => {
          const srv = serverBySlug.get(row.product_slug);
          const planName = row.subscription?.plan?.name || row.subscription?.plan_code || 'No plan';
          const expiryNote = daysLeftLabel(row.subscription) || (expiryDateOf(row.subscription) ? formatDate(expiryDateOf(row.subscription)) : '');
          return (
            <ListRow
              title={row.name}
              subtitle={`${row.owner_email || row.owner_name || '—'} · ${planName}${expiryNote ? ` · ${expiryNote}` : ''}`}
              tag={
                srv ? (
                  <EnvTag label={getShortEnvLabel(srv.environment, srv.base_url)} environment={srv.environment} />
                ) : undefined
              }
              badge={<ExpiryBadge sub={row.subscription} />}
              showChevron
              divider={false}
            />
          );
        }}
      />

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => setMenuAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {canManage && (
          <MenuItem
            disabled={syncing}
            onClick={() => {
              setMenuAnchor(null);
              void handleSync();
            }}
          >
            <ListItemIcon><SyncOutlinedIcon fontSize="small" /></ListItemIcon>
            <ListItemText>{syncing ? 'Syncing…' : 'Sync from ERP'}</ListItemText>
          </MenuItem>
        )}
        <MenuItem
          disabled={rowCount === 0}
          onClick={() => {
            setMenuAnchor(null);
            void handleExport();
          }}
        >
          <ListItemIcon><DownloadOutlinedIcon fontSize="small" /></ListItemIcon>
          <ListItemText>Export CSV</ListItemText>
        </MenuItem>
      </Menu>
    </Stack>
  );
}

/** Plan expiry badge: amber Trial, green Active, amber Expiring soon (<=7 days), red Expired. */
export function ExpiryBadge({ sub }: { sub: Subscription | null | undefined }) {
  if (!sub) return <StatusBadge tone="neutral" label="No plan" />;
  const kind = getExpiryKind(sub);
  if (kind === 'expired') return <StatusBadge tone="red" label="Expired" />;
  if (sub.status === 'trial') return <StatusBadge tone="amber" label="Trial" />;
  if (kind === 'expiring') return <StatusBadge tone="amber" label="Expiring soon" />;
  return <StatusBadge tone="green" label="Active" />;
}

/** "12 days left" / "Expires today" / "Expired 3 days ago" from days_to_expiry. */
export function daysLeftLabel(sub: Subscription | null | undefined): string {
  const d = sub?.days_to_expiry;
  if (d === null || d === undefined) return '';
  if (d < 0) return `Expired ${Math.abs(d)} day${Math.abs(d) === 1 ? '' : 's'} ago`;
  if (d === 0) return 'Expires today';
  return `${d} day${d === 1 ? '' : 's'} left`;
}
