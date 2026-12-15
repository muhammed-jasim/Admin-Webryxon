import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import PeopleOutlinedIcon from '@mui/icons-material/PeopleOutlined';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import { type GridColDef, type GridPaginationModel, type GridSortModel } from '@mui/x-data-grid';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import api, { extractErrorMessage } from '../../services/api';
import { showSnackbar } from '../../app/uiSlice';
import { useConfirm } from '../../components/common/ConfirmDialog';
import PageHeader from '../../components/common/PageHeader';
import StatusChip from '../../components/common/StatusChip';
import ResponsiveDataGrid from '../../components/common/ResponsiveDataGrid';
import { formatDate } from '../../utils/format';
import type { Paginated, Plan, Tenant } from '../../types/api';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'trial', label: 'Trial' },
  { value: 'active', label: 'Active' },
  { value: 'trial_expired', label: 'Trial expired' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'expired', label: 'Expired' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function UsersPage() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const user = useSelector((state: RootState) => state.auth.user);
  const productSlug = useSelector((state: RootState) => state.ui.productSlug);
  const canManage = user?.role === 'super_admin' || user?.role === 'admin';

  const [rows, setRows] = useState<Tenant[]>([]);
  const [rowCount, setRowCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [planCode, setPlanCode] = useState('');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [paginationModel, setPaginationModel] = useState<GridPaginationModel>({ page: 0, pageSize: 25 });
  const [sortModel, setSortModel] = useState<GridSortModel>([{ field: 'external_created_at', sort: 'desc' }]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => setSearch(searchInput.trim()), 400);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [searchInput]);

  // Reset paging when filters/product change.
  useEffect(() => {
    setPaginationModel((prev) => (prev.page === 0 ? prev : { ...prev, page: 0 }));
    setSelectedIds([]);
  }, [search, status, planCode, productSlug]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get<Paginated<Plan>>('/plans/', {
          params: { page_size: 100, ...(productSlug !== 'all' ? { product: productSlug } : {}) },
        });
        if (!cancelled) setPlans(res.data.results ?? []);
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
      ...(status ? { status } : {}),
      ...(planCode ? { plan: planCode } : {}),
    }),
    [productSlug, search, status, planCode]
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
      setError(extractErrorMessage(err, 'Could not load users.'));
    } finally {
      setLoading(false);
    }
  }, [filterParams, ordering, paginationModel]);

  useEffect(() => {
    void load();
  }, [load]);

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
      { field: 'product_name', headerName: 'Product', minWidth: 130 },
      {
        field: 'plan',
        headerName: 'Plan',
        minWidth: 120,
        sortable: false,
        valueGetter: (_v, row) => row.subscription?.plan?.name || row.subscription?.plan_code || '—',
        renderCell: (params) => (
          <Chip label={params.row.subscription?.plan?.name || params.row.subscription?.plan_code || 'No plan'} size="small" variant="outlined" />
        ),
      },
      {
        field: 'status',
        headerName: 'Status',
        minWidth: 120,
        sortable: false,
        renderCell: (params) => <StatusChip status={params.row.subscription?.status} />,
      },
      {
        field: 'usage',
        headerName: 'Users / Products',
        minWidth: 140,
        sortable: false,
        valueGetter: (_v, row) => `${row.usage_summary?.users_used ?? 0} / ${row.usage_summary?.products_used ?? 0}`,
      },
      {
        field: 'external_created_at',
        headerName: 'Signed up',
        minWidth: 130,
        valueGetter: (_v, row) => formatDate(row.external_created_at || row.created_at),
      },
      {
        field: 'is_onboarded',
        headerName: 'Onboarded',
        minWidth: 110,
        renderCell: (params) => <Chip label={params.row.is_onboarded ? 'Yes' : 'No'} size="small" color={params.row.is_onboarded ? 'success' : 'default'} variant="outlined" />,
      },
    ],
    []
  );

  const handleBulk = async (action: 'suspend' | 'reactivate') => {
    if (!selectedIds.length) return;
    const ok = await confirm({
      title: action === 'suspend' ? `Suspend ${selectedIds.length} account(s)?` : `Reactivate ${selectedIds.length} account(s)?`,
      message:
        action === 'suspend'
          ? 'Each account will be suspended in the product (ERP) immediately. Tenants keep their data and can be reactivated.'
          : 'Each account will be reactivated in the product (ERP).',
      confirmLabel: action === 'suspend' ? 'Suspend' : 'Reactivate',
      destructive: action === 'suspend',
    });
    if (!ok) return;
    setBulkBusy(true);
    try {
      const res = await api.post('/tenants/bulk/', { ids: selectedIds, action, params: {} });
      const results = (res.data as { results?: Array<{ ok: boolean }> }).results ?? [];
      const failed = results.filter((r) => !r.ok).length;
      dispatch(showSnackbar({
        message: failed ? `Done with ${failed} failure(s) — see product details.` : `${results.length} account(s) updated.`,
        severity: failed ? 'warning' : 'success',
      }));
      setSelectedIds([]);
      await load();
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Bulk action failed.'), severity: 'error' }));
    } finally {
      setBulkBusy(false);
    }
  };

  const handleExport = async () => {
    try {
      const res = await api.get('/tenants/export/', { params: filterParams, responseType: 'blob' });
      const url = URL.createObjectURL(res.data as Blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'webryxon-tenants.csv';
      link.click();
      URL.revokeObjectURL(url);
      dispatch(showSnackbar({ message: 'CSV export downloaded.', severity: 'success' }));
    } catch (err) {
      dispatch(showSnackbar({ message: extractErrorMessage(err, 'Export failed.'), severity: 'error' }));
    }
  };

  return (
    <Stack spacing={2.5}>
      <PageHeader
        title="Users"
        subtitle="Companies/tenants across your products (ERP first). Mirrored from each product — sync from Products to refresh."
        actions={
          <Button variant="outlined" startIcon={<DownloadOutlinedIcon fontSize="small" />} onClick={() => void handleExport()} disabled={rowCount === 0}>
            Export CSV
          </Button>
        }
      />

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
        <TextField
          placeholder="Search company, owner, email…"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          slotProps={{
            input: {
              startAdornment: <SearchOutlinedIcon fontSize="small" color="action" sx={{ mr: 1 }} />,
            },
          }}
          sx={{ flex: 1 }}
        />
        <Stack direction="row" spacing={1.5} sx={{ flex: { md: '0 1 360px' } }}>
          <TextField select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ flex: 1, minWidth: 0 }}>
            {STATUS_OPTIONS.map((opt) => (
              <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>
            ))}
          </TextField>
          <TextField select label="Plan" value={planCode} onChange={(e) => setPlanCode(e.target.value)} sx={{ flex: 1, minWidth: 0 }}>
            <MenuItem value="">All plans</MenuItem>
            {plans.map((plan) => (
              <MenuItem key={plan.id} value={plan.code}>{plan.name}</MenuItem>
            ))}
          </TextField>
        </Stack>
      </Stack>

      {canManage && selectedIds.length > 0 && (
        <Paper
          variant="outlined"
          sx={{
            p: 1.5,
            borderRadius: 3,
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            position: 'sticky',
            top: 'calc(60px + var(--safe-area-top))',
            zIndex: 5,
          }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="body2" fontWeight={600} sx={{ color: 'inherit' }}>
              {selectedIds.length} selected
            </Typography>
            <Button size="small" variant="contained" color="inherit" sx={{ color: 'error.main' }} disabled={bulkBusy} onClick={() => void handleBulk('suspend')}>
              Suspend
            </Button>
            <Button size="small" variant="outlined" sx={{ color: '#ffffff', borderColor: 'rgba(255,255,255,0.6)' }} disabled={bulkBusy} onClick={() => void handleBulk('reactivate')}>
              Reactivate
            </Button>
            <Button size="small" sx={{ color: '#ffffff' }} disabled={bulkBusy} onClick={() => setSelectedIds([])}>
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
        emptyDescription="Sync the ERP product (Products → Sync now) and its companies will appear here."
        emptyAction={
          <Button variant="contained" size="small" onClick={() => navigate('/products')}>
            Open Products
          </Button>
        }
        renderMobileCard={(row) => (
          <Stack spacing={0.75}>
            <Stack direction="row" spacing={1} alignItems="flex-start" justifyContent="space-between">
              <Stack spacing={0.25} sx={{ minWidth: 0 }}>
                <Typography variant="subtitle2" noWrap>{row.name}</Typography>
                <Typography variant="caption" color="text.secondary" noWrap>{row.owner_email || row.owner_name || '—'}</Typography>
              </Stack>
              <Box sx={{ flexShrink: 0, ml: 0.5 }}>
                <StatusChip status={row.subscription?.status} />
              </Box>
            </Stack>
            <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
              <Chip label={row.subscription?.plan?.name || row.subscription?.plan_code || 'No plan'} size="small" variant="outlined" />
              <Chip label={row.product_name} size="small" variant="outlined" />
              <Chip icon={<PeopleOutlinedIcon fontSize="small" />} label={`${row.usage_summary?.users_used ?? 0} users`} size="small" variant="outlined" />
            </Stack>
            <Typography variant="caption" color="text.secondary">
              Signed up {formatDate(row.external_created_at || row.created_at)} · #{row.external_id}
            </Typography>
          </Stack>
        )}
      />
    </Stack>
  );
}
