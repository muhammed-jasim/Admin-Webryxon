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
 * Responsive data grid:
 * - Mobile (< md): clean stacked list card with minimal rows (no long tables).
 * - Desktop (>= md): MUI X DataGrid with server-side pagination & sorting.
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
    return <LoadingView rows={4} delayMs={200} />;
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
      <Stack spacing={1.5}>
        {error && <StaleRefreshNotice onRetry={onRetry} />}
        <Paper variant="outlined" sx={{ borderRadius: '16px', overflow: 'hidden' }}>
          {rows.map((row, idx) => (
            <Box
              key={row.id}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                borderBottom: idx < rows.length - 1 ? '1px solid' : 'none',
                borderColor: 'divider',
                cursor: onRowClick ? 'pointer' : 'default',
                '&:active': onRowClick ? { bgcolor: 'action.hover' } : undefined,
              }}
            >
              {checkboxSelection && (
                <Box sx={{ pl: 1, display: 'flex', alignItems: 'center' }}>
                  <Checkbox
                    checked={selected.has(String(row.id))}
                    onChange={(e) => toggleSelection(row.id, e.target.checked)}
                    onClick={(e) => e.stopPropagation()}
                    inputProps={{ 'aria-label': 'Select item' }}
                    sx={{ minWidth: 44, minHeight: 44 }}
                  />
                </Box>
              )}
              <Box sx={{ flex: 1, minWidth: 0 }}>
                {renderMobileCard ? (
                  renderMobileCard(row)
                ) : (
                  <Box sx={{ px: 2, py: 1.5 }}>
                    <RowSummary row={row} columns={columns} />
                  </Box>
                )}
              </Box>
            </Box>
          ))}
        </Paper>
        {totalPages > 1 && (
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
            <Button
              variant="outlined"
              size="small"
              disabled={paginationModel.page <= 0}
              onClick={() => onPaginationModelChange({ ...paginationModel, page: paginationModel.page - 1 })}
            >
              Previous
            </Button>
            <Typography variant="caption" color="text.secondary">
              {paginationModel.page + 1} / {totalPages} ({rowCount})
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
      <Paper variant="outlined" sx={{ borderRadius: '16px', overflow: 'hidden' }}>
        <Box sx={{ height: gridHeight, width: '100%' }}>
          <DataGrid
            rows={rows}
            columns={columns}
            rowCount={rowCount}
            density="compact"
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
              fontSize: '0.875rem',
              '& .MuiDataGrid-cell': { fontSize: '0.875rem', py: 0.5 },
              '& .MuiDataGrid-columnHeaderTitle': { fontSize: '0.75rem', fontWeight: 600 },
              '& .MuiDataGrid-columnHeaders': { bgcolor: 'var(--wx-surface-subtle)', borderBottom: '1px solid', borderColor: 'divider' },
              '& .MuiDataGrid-row': { cursor: onRowClick ? 'pointer' : 'default' },
              '& .MuiDataGrid-row:hover': { bgcolor: 'action.hover' },
              '& .MuiTablePagination-root': { fontSize: '0.75rem' },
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
  const first = columns[0];
  const second = columns[1];
  return (
    <Stack spacing={0.25}>
      <Typography variant="subtitle2" noWrap>
        {String(record[first?.field ?? 'id'] ?? '—')}
      </Typography>
      {second && (
        <Typography variant="body2" color="text.secondary" noWrap>
          {String(record[second.field] ?? '—')}
        </Typography>
      )}
    </Stack>
  );
}
