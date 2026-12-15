import { Chip } from '@mui/material';
import { prettyStatus } from '../../utils/format';

type ChipColor = 'success' | 'warning' | 'error' | 'info' | 'default' | 'primary';

const STATUS_COLORS: Record<string, ChipColor> = {
  active: 'success',
  healthy: 'success',
  trial: 'info',
  onboarded: 'success',
  suspended: 'error',
  unhealthy: 'error',
  expired: 'error',
  trial_expired: 'warning',
  maintenance: 'warning',
  unknown: 'default',
  inactive: 'default',
  cancelled: 'default',
  pending: 'warning',
};

export default function StatusChip({ status, label }: { status: string | null | undefined; label?: string }) {
  const key = (status || '').toLowerCase();
  return (
    <Chip
      label={label ?? prettyStatus(status)}
      color={STATUS_COLORS[key] ?? 'default'}
      size="small"
      variant="outlined"
      sx={{ fontWeight: 600 }}
    />
  );
}
