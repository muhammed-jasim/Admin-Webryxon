import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { InputAdornment, MenuItem, Stack, TextField, Typography } from '@mui/material';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import { type GridColDef, type GridPaginationModel, type GridSortModel } from '@mui/x-data-grid';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import type { RootState } from '../../app/store';
import api, { extractErrorMessage } from '../../services/api';
import { useTopBar } from '../../components/layout/TopBarContext';
import { EnvTag, ListRow, StatusBadge } from '../../components/ui';
import ResponsiveDataGrid from '../../components/common/ResponsiveDataGrid';
import { formatCurrency } from '../../utils/format';
import { getShortEnvLabel } from '../../utils/products';
import type { Paginated, Plan, Product } from '../../types/api';

export default function PlansPage() {
  const navigate = useNavigate();
  const productSlug = useSelector((state: RootState) => state.ui.productSlug);

  const [rows, setRows] = useState<Plan[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [rowCount, setRowCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [paginationModel, setPaginationModel] = useState<GridPaginationModel>({ page: 0, pageSize: 25 });
  const [sortModel, setSortModel] = useState<GridSortModel>([{ field: 'sort_order', sort: 'asc' }]);
  const debounceRef = useRef<number | null>(null);

  useTopBar({ title: 'Plans', subtitle: `${rowCount} tiers` });

  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => setSearch(searchInput.trim()), 400);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [searchInput]);

  useEffect(() => {
    setPaginationModel((prev) => (prev.page === 0 ? prev : { ...prev, page: 0 }));
  }, [search, status, productSlug]);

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
    if (!sort) return 'sort_order';
    return sort.sort === 'asc' ? sort.field : `-${sort.field}`;
  }, [sortModel]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<Paginated<Plan>>('/plans/', {
        params: {
          ...(productSlug !== 'all' ? { product: productSlug } : {}),
          ...(search ? { search } : {}),
          ...(status ? { status } : {}),
          ordering,
          page: paginationModel.page + 1,
          page_size: paginationModel.pageSize,
        },
      });
      setRows(res.data.results ?? []);
      setRowCount(res.data.count ?? 0);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load plans.'));
    } finally {
      setLoading(false);
    }
  }, [productSlug, search, status, ordering, paginationModel]);

  useEffect(() => {
    void load();
  }, [load]);

  const serverBySlug = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.slug, p);
    return map;
  }, [products]);

  const columns = useMemo<GridColDef<Plan>[]>(
    () => [
      {
        field: 'name',
        headerName: 'Plan',
        flex: 1.3,
        minWidth: 180,
        renderCell: (params) => (
          <Stack spacing={0} sx={{ py: 0.75 }}>
            <Typography variant="body2" fontWeight={600} noWrap>{params.row.name}</Typography>
            <Typography variant="caption" color="text.secondary" noWrap>
              {params.row.code}
            </Typography>
          </Stack>
        ),
      },
      { field: 'product_name', headerName: 'Server', minWidth: 140 },
      {
        field: 'monthly_price',
        headerName: 'Monthly',
        minWidth: 120,
        valueGetter: (_v, row) => formatCurrency(row.monthly_price, row.currency),
      },
      {
        field: 'yearly_price',
        headerName: 'Yearly',
        minWidth: 120,
        valueGetter: (_v, row) => formatCurrency(row.yearly_price, row.currency),
      },
      {
        field: 'tenants_count',
        headerName: 'Companies',
        minWidth: 110,
        valueGetter: (_v, row) => row.tenants_count,
      },
      {
        field: 'status',
        headerName: 'Status',
        minWidth: 110,
        sortable: false,
        renderCell: (params) => <StatusBadge status={params.row.status} />,
      },
    ],
    []
  );

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
        <TextField
          placeholder="Search plan name, code…"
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
        <TextField
          select
          label="Status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          sx={{ minWidth: 180 }}
        >
          <MenuItem value="">All statuses</MenuItem>
          <MenuItem value="active">Active</MenuItem>
          <MenuItem value="inactive">Inactive</MenuItem>
        </TextField>
      </Stack>

      <ResponsiveDataGrid<Plan>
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
        onRowClick={(row) => navigate(`/plans/${row.id}`)}
        emptyTitle="No plans yet"
        emptyDescription="Sync a product server to pull plans."
        renderMobileCard={(row) => {
          const srv = serverBySlug.get(row.product_slug);
          return (
            <ListRow
              title={row.name}
              subtitle={`${formatCurrency(row.monthly_price, row.currency)}/mo · ${row.tenants_count} companies`}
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
