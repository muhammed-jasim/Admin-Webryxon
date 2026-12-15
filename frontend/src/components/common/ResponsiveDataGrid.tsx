import type { ReactNode } from 'react';
import {
  Box,
  Button,
  Checkbox,
  Paper,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { DataGrid, type GridColDef, type GridPaginationModel, type GridRowId, type GridSortModel } from '@mui/x-data-grid';
import { EmptyStateView, ErrorStateView, LoadingView, StaleRefreshNotice } from './StateViews';

/**
 * Responsive data grid: MUI X DataGrid (server-side) on ≥md, card list below —
 * same pattern as ERP ResponsiveListTable, upgraded to DataGrid per spec.
 */
export default function ResponsiveDataGrid<T extends { id: number }>({
  columns,
  rows,
  loading = false,
  error = null,
  onRetry,
  rowCount,
  paginationModel,
  onPaginationModelChange,
  sortModel,
  onSortModelChange,
  onRowClick,
  renderMobileCard,
  checkboxSelection = false,
  selectedIds,
  onSelectionChange,
  emptyTitle = 'No records found',
  emptyDescription,
  emptyAction,
}: {
  columns: GridColDef<T>[];
  rows: T[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  rowCount: number;
  paginationModel: GridPaginationModel;
  onPaginationModelChange: (model: GridPaginationModel) => void;
  sortModel?: GridSortModel;
  onSortModelChange?: (model: GridSortModel) => void;
  onRowClick?: (row: T) => void;
  renderMobileCard?: (row: T) => ReactNode;
  checkboxSelection?: boolean;
  selectedIds?: number[];
  onSelectionChange?: (ids: number[]) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
}) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const hasRows = rows.length > 0;

  if (loading && !hasRows) {
    return <LoadingView rows={4} delayMs={300} />;
  }
  if (error && !hasRows) {
    return <ErrorStateView message={error} onRetry={onRetry} />;
  }
  if (!hasRows) {
    return <EmptyStateView title={emptyTitle} description={emptyDescription} action={emptyAction} />;
  }

  const selected = new Set((selectedIds ?? []).map(String));
  const toggleSelection = (id: number, checked: boolean) => {
    if (!onSelectionChange) return;
    const next = new Set(selectedIds ?? []);
    if (checked) next.add(id);
    else next.delete(id);
    onSelectionChange(Array.from(next));
  };

  if (isMobile) {
    const totalPages = Math.max(1, Math.ceil(rowCount / paginationModel.pageSize));
    return (
      <Stack spacing={1.25}>
        {error && <StaleRefreshNotice onRetry={onRetry} />}
        {rows.map((row) => (
          <Paper
            key={row.id}
            variant="outlined"
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            sx={{
              p: 1.5,
              borderRadius: 2,
              cursor: onRowClick ? 'pointer' : 'default',
              transition: 'border-color 120ms ease, background-color 120ms ease',
              '&:active': onRowClick ? { bgcolor: 'action.hover' } : undefined,
            }}
          >
            <Stack direction="row" spacing={0.5} alignItems="flex-start">
              {checkboxSelection && (
                <Checkbox
                  checked={selected.has(String(row.id))}
                  onChange={(e) => toggleSelection(row.id, e.target.checked)}
                  onClick={(e) => e.stopPropagation()}
                  size="small"
                  sx={{ mt: -0.5, ml: -0.75 }}
                  inputProps={{ 'aria-label': 'Select row' }}
                />
              )}
              <Box sx={{ flex: 1, minWidth: 0 }}>{renderMobileCard ? renderMobileCard(row) : <RowSummary row={row} columns={columns} />}</Box>
            </Stack>
          </Paper>
        ))}
        {totalPages > 1 && (
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" sx={{ pt: 0.5 }}>
            <Button
              variant="outlined"
              size="small"
              disabled={paginationModel.page <= 0}
              onClick={() => onPaginationModelChange({ ...paginationModel, page: paginationModel.page - 1 })}
            >
              Previous
            </Button>
            <Typography variant="caption" color="text.secondary">
              Page {paginationModel.page + 1} of {totalPages} · {rowCount} items
            </Typography>
            <Button
              variant="outlined"
              size="small"
              disabled={paginationModel.page >= totalPages - 1}
              onClick={() => onPaginationModelChange({ ...paginationModel, page: paginationModel.page + 1 })}
            >
              Next
            </Button>
          </Stack>
        )}
      </Stack>
    );
  }

  const gridHeight = Math.min(620, 56 + rows.length * 53);
  return (
    <Stack spacing={1.5}>
      {error && <StaleRefreshNotice onRetry={onRetry} />}
      <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
        <Box sx={{ height: gridHeight, width: '100%' }}>
          <DataGrid
            rows={rows}
            columns={columns}
            rowCount={rowCount}
            loading={loading}
            paginationMode="server"
            sortingMode="server"
            paginationModel={paginationModel}
            onPaginationModelChange={onPaginationModelChange}
            sortModel={sortModel}
            onSortModelChange={onSortModelChange}
            pageSizeOptions={[10, 25, 50, 100]}
            disableRowSelectionOnClick={!checkboxSelection}
            checkboxSelection={checkboxSelection}
            rowSelectionModel={selectedIds ?? []}
            onRowSelectionModelChange={
              onSelectionChange
                ? (model) => onSelectionChange((model as GridRowId[]).map(Number))
                : undefined
            }
            onRowClick={onRowClick ? (params) => onRowClick(params.row as T) : undefined}
            getRowId={(row) => row.id}
            sx={{
              border: 'none',
              '& .MuiDataGrid-columnHeaders': { bgcolor: 'background.default', borderBottom: '1px solid', borderColor: 'divider' },
              '& .MuiDataGrid-row:hover': { bgcolor: 'action.hover' },
            }}
            slotProps={{
              loadingOverlay: { variant: 'linear-progress' },
            }}
          />
        </Box>
      </Paper>
    </Stack>
  );
}

function RowSummary({ row, columns }: { row: object; columns: GridColDef[] }) {
  const record = row as Record<string, unknown>;
  return (
    <Stack spacing={0.5}>
      {columns.slice(0, 5).map((col) => (
        <Stack key={String(col.field)} direction="row" justifyContent="space-between" spacing={1.5}>
          <Box component="span" sx={{ color: 'text.secondary', fontSize: '0.8125rem' }}>
            {col.headerName}
          </Box>
          <Box component="span" sx={{ fontWeight: 500, textAlign: 'right', fontSize: '0.8125rem', overflowWrap: 'anywhere' }}>
            {String(record[col.field] ?? '—')}
          </Box>
        </Stack>
      ))}
    </Stack>
  );
}
