import { useEffect, useState } from 'react';
import { Box, Button, Paper, Skeleton, Stack, Typography } from '@mui/material';
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined';
import InboxOutlinedIcon from '@mui/icons-material/InboxOutlined';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';

/**
 * State views ported from ERP `components/common/StateViews.jsx`:
 * light-touch delayed skeleton (no flash on fast loads), empty, error, stale.
 */
export function LoadingView({ rows = 3, delayMs = 300 }: { rows?: number; delayMs?: number }) {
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
    <Stack spacing={1.5} aria-busy="true">
      {Array.from({ length: rows }).map((_, idx) => (
        <Paper key={idx} variant="outlined" sx={{ p: 2, borderRadius: 2.5 }}>
          <Stack direction="row" spacing={2} alignItems="center">
            <Skeleton variant="circular" width={40} height={40} />
            <Stack spacing={1} sx={{ flex: 1 }}>
              <Skeleton variant="text" width={`${42 + (idx % 3) * 14}%`} height={18} />
              <Skeleton variant="text" width="65%" height={14} />
            </Stack>
            <Skeleton variant="rounded" width={72} height={24} sx={{ borderRadius: 999 }} />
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
      sx={{
        px: 1.5,
        py: 0.75,
        borderRadius: 2,
        bgcolor: (t) => t.palette.warning.main + '14',
        border: '1px solid',
        borderColor: 'warning.main',
      }}
    >
      <Typography variant="caption" color="text.secondary">
        Could not refresh — showing last saved data.
      </Typography>
      {onRetry && (
        <Button size="small" startIcon={<RefreshOutlinedIcon sx={{ fontSize: 14 }} />} onClick={onRetry}>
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
  action?: React.ReactNode;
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
        gap: 0.75,
        borderRadius: 3,
      }}
    >
      <Box
        sx={{
          width: 40,
          height: 40,
          borderRadius: 2,
          bgcolor: 'action.hover',
          color: 'primary.main',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <InboxOutlinedIcon fontSize="small" />
      </Box>
      <Typography variant="subtitle2">{title}</Typography>
      {description && (
        <Typography variant="caption" color="text.secondary" maxWidth={340}>
          {description}
        </Typography>
      )}
      {action && <Box sx={{ mt: 0.75 }}>{action}</Box>}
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
        gap: 1,
        borderColor: 'error.main',
        borderRadius: 3,
      }}
    >
      <ErrorOutlineOutlinedIcon color="error" fontSize="small" />
      <Typography variant="body2" fontWeight={500}>
        {message}
      </Typography>
      {onRetry && (
        <Button variant="outlined" color="error" onClick={onRetry}>
          Retry
        </Button>
      )}
    </Paper>
  );
}
