import { useEffect, useState, type ReactNode } from 'react';
import { Box, Button, Paper, Skeleton, Stack, Typography } from '@mui/material';
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined';
import InboxOutlinedIcon from '@mui/icons-material/InboxOutlined';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';

export function LoadingView({ rows = 3, delayMs = 200 }: { rows?: number; delayMs?: number }) {
  const [show, setShow] = useState(delayMs === 0);

  useEffect(() => {
    if (delayMs === 0) return undefined;
    const t = setTimeout(() => setShow(true), delayMs);
    return () => clearTimeout(t);
  }, [delayMs]);

  if (!show) {
    return <Box sx={{ minHeight: 120 }} />;
  }

  return (
    <Stack spacing={1.5} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, idx) => (
        <Paper key={idx} variant="outlined" sx={{ p: 2, borderRadius: '16px' }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Stack spacing={0.75} sx={{ flex: 1, minWidth: 0 }}>
              <Skeleton variant="text" width={`${45 + (idx % 3) * 14}%`} height={20} />
              <Skeleton variant="text" width="70%" height={16} />
            </Stack>
            <Skeleton variant="rounded" width={72} height={26} sx={{ borderRadius: 999 }} />
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
}

export function StaleRefreshNotice({ onRetry }: { onRetry?: () => void }) {
  return (
    <Stack
      direction="row"
      alignItems="center"
      justifyContent="space-between"
      spacing={1}
      sx={{
        px: 1.5,
        py: 1,
        borderRadius: '12px',
        bgcolor: 'var(--wx-status-amber-bg)',
        border: '1px solid',
        borderColor: 'warning.main',
      }}
    >
      <Typography variant="caption" color="text.primary" fontWeight={500}>
        Could not refresh — showing last saved data.
      </Typography>
      {onRetry && (
        <Button size="small" startIcon={<RefreshOutlinedIcon fontSize="small" />} onClick={onRetry}>
          Retry
        </Button>
      )}
    </Stack>
  );
}

export function EmptyStateView({
  title = 'No records found',
  description,
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <Paper
      variant="outlined"
      sx={{
        p: 3,
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 1,
        borderRadius: '16px',
      }}
    >
      <Box
        sx={{
          width: 44,
          height: 44,
          borderRadius: '12px',
          bgcolor: 'var(--wx-surface-subtle)',
          color: 'text.secondary',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <InboxOutlinedIcon fontSize="small" />
      </Box>
      <Typography variant="subtitle1">{title}</Typography>
      {description && (
        <Typography variant="body2" color="text.secondary" maxWidth={360}>
          {description}
        </Typography>
      )}
      {action && <Box sx={{ mt: 0.5 }}>{action}</Box>}
    </Paper>
  );
}

export function ErrorStateView({
  message = 'Unable to load data.',
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <Paper
      variant="outlined"
      sx={{
        p: 2.5,
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 1.25,
        borderColor: 'error.main',
        borderRadius: '16px',
      }}
    >
      <Box
        sx={{
          width: 40,
          height: 40,
          borderRadius: '12px',
          bgcolor: 'var(--wx-status-red-bg)',
          color: 'error.main',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ErrorOutlineOutlinedIcon fontSize="small" />
      </Box>
      <Typography variant="body2" fontWeight={500}>
        {message}
      </Typography>
      {onRetry && (
        <Button variant="outlined" color="error" onClick={onRetry}>
          Try again
        </Button>
      )}
    </Paper>
  );
}
