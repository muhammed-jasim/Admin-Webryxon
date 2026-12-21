import { useCallback, useEffect, useMemo, useState } from 'react';
import { FormControlLabel, MenuItem, Stack, Switch, TextField } from '@mui/material';
import { type GridColDef, type GridPaginationModel, type GridSortModel } from '@mui/x-data-grid';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import type { RootState } from '../../app/store';
import api, { extractErrorMessage } from '../../services/api';
import { useTopBar } from '../../components/layout/TopBarContext';
import { EnvTag, ListRow, StatusBadge } from '../../components/ui';
import ResponsiveDataGrid from '../../components/common/ResponsiveDataGrid';
import { formatDate } from '../../utils/format';
import { getShortEnvLabel } from '../../utils/products';
import type { Paginated, Product, Subscription } from '../../types/api';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'trial', label: 'Trial' },
  { value: 'active', label: 'Active' },
  { value: 'trial_expired', label: 'Trial expired' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'expired', label: 'Expired' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function SubscriptionsPage() {
  const navigate = useNavigate();
  const productSlug = useSelector((state: RootState) => state.ui.productSlug);

  const [rows, setRows] = useState<Subscription[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [rowCount, setRowCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [expiringSoon, setExpiringSoon] = useState(false);
  const [paginationModel, setPaginationModel] = useState<GridPaginationModel>({ page: 0, pageSize: 25 });
  const [sortModel, setSortModel] = useState<GridSortModel>([{ field: 'renewal_date', sort: 'asc' }]);

  useTopBar({ title: 'Subscriptions', subtitle: `${rowCount} records` });

  useEffect(() => {
    setPaginationModel((prev) => (prev.page === 0 ? prev : { ...prev, page: 0 }));
  }, [status, expiringSoon, productSlug]);

  useEffect(() => {
    let cancelled = false;
    api
      .get<Paginated<Product>>('/products/', { params: { page_size: 100 } })
      .then((res) => {
        if (!cancelled) setProducts(res.data.results ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const ordering = useMemo(() => {
    const sort = sortModel[0];
    if (!sort) return 'renewal_date';
    return sort.sort === 'asc' ? sort.field : `-${sort.field}`;
  }, [sortModel]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<Paginated<Subscription>>('/subscriptions/', {
        params: {
          ...(productSlug !== 'all' ? { product: productSlug } : {}),
          ...(status ? { status } : {}),
          ...(expiringSoon ? { expiring_soon: '1' } : {}),
          ordering,
          page: paginationModel.page + 1,
          page_size: paginationModel.pageSize,
        },
      });
      setRows(res.data.results ?? []);
      setRowCount(res.data.count ?? 0);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load subscriptions.'));
    } finally {
      setLoading(false);
    }
  }, [productSlug, status, expiringSoon, ordering, paginationModel]);

  useEffect(() => {
    void load();
  }, [load]);

  const serverBySlug = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.slug, p);
    return map;
  }, [products]);

  const columns = useMemo<GridColDef<Subscription>[]>(
    () => [
      { field: 'tenant_name', headerName: 'Company', flex: 1.4, minWidth: 180 },
      { field: 'product_name', headerName: 'Server', minWidth: 140 },
      {
        field: 'plan',
        headerName: 'Plan',
        minWidth: 130,
        sortable: false,
        valueGetter: (_v, row) => row.plan?.name || row.plan_code || '—',
      },
      {
        field: 'status',
        headerName: 'Status',
        minWidth: 120,
        sortable: false,
        renderCell: (params) => <StatusBadge status={params.row.status} />,
      },
      {
        field: 'renewal_date',
        headerName: 'Renewal',
        minWidth: 130,
        valueGetter: (_v, row) => formatDate(row.renewal_date),
      },
    ],
    []
  );

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }}>
        <TextField
          select
          label="Status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          sx={{ minWidth: 200 }}
        >
          {STATUS_OPTIONS.map((opt) => (
            <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>
          ))}
        </TextField>
        <FormControlLabel
          control={<Switch checked={expiringSoon} onChange={(e) => setExpiringSoon(e.target.checked)} />}
          label="Expiring within 14 days"
          sx={{ minHeight: 44 }}
        />
      </Stack>

      <ResponsiveDataGrid<Subscription>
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
        onRowClick={(row) => navigate(`/users/${row.tenant_id}`)}
        emptyTitle="No subscriptions yet"
        emptyDescription="Sync a product server to pull subscriptions."
        renderMobileCard={(row) => {
          const srv = serverBySlug.get(row.product_slug);
          const planName = row.plan?.name || row.plan_code || 'No plan';
          const dateText = row.renewal_date
            ? `Renews ${formatDate(row.renewal_date)}`
            : row.trial_end
              ? `Trial ends ${formatDate(row.trial_end)}`
              : 'No renewal date';
          return (
            <ListRow
              title={row.tenant_name}
              subtitle={`${planName} · ${dateText}`}
              tag={
                srv ? (
                  <EnvTag label={getShortEnvLabel(srv.environment, srv.base_url)} environment={srv.environment} />
                ) : undefined
              }
              badge={<StatusBadge status={row.status} />}
              showChevron
              divider={false}
            />
          );
        }}
      />
    </Stack>
  );
}
