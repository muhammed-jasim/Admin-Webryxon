import type { ReactNode } from 'react';
import { Box, Chip, Stack, Typography } from '@mui/material';
import { prettyStatus } from '../../utils/format';

export type SemanticTone = 'green' | 'amber' | 'red' | 'neutral';

const STATUS_TONE: Record<string, SemanticTone> = {
  active: 'green',
  healthy: 'green',
  onboarded: 'green',
  enabled: 'green',
  trial: 'amber',
  maintenance: 'amber',
  warning: 'amber',
  pending: 'amber',
  trial_expired: 'amber',
  suspended: 'red',
  unhealthy: 'red',
  expired: 'red',
  error: 'red',
  unknown: 'neutral',
  inactive: 'neutral',
  cancelled: 'neutral',
};

const TONE_VARS: Record<SemanticTone, { color: string; bg: string }> = {
  green: { color: 'var(--wx-status-green)', bg: 'var(--wx-status-green-bg)' },
  amber: { color: 'var(--wx-status-amber)', bg: 'var(--wx-status-amber-bg)' },
  red: { color: 'var(--wx-status-red)', bg: 'var(--wx-status-red-bg)' },
  neutral: { color: 'var(--wx-text-muted)', bg: 'var(--wx-surface-subtle)' },
};

export function getStatusTone(status: string | null | undefined): SemanticTone {
  return STATUS_TONE[(status || '').toLowerCase()] ?? 'neutral';
}

export function StatusDot({
  tone = 'neutral',
  size = 8,
}: {
  tone?: SemanticTone;
  size?: number;
}) {
  const color =
    tone === 'neutral' ? 'var(--wx-text-muted)' : TONE_VARS[tone].color;
  return (
    <Box
      aria-hidden="true"
      sx={{
        width: size,
        height: size,
        borderRadius: '50%',
        bgcolor: color,
        flexShrink: 0,
      }}
    />
  );
}

/**
 * Calm status badge: green / amber / red only for status, >=12px font.
 */
export function StatusBadge({
  status,
  label,
  tone: explicitTone,
  withDot = false,
}: {
  status?: string | null;
  label?: string;
  tone?: SemanticTone;
  withDot?: boolean;
}) {
  const tone = explicitTone ?? getStatusTone(status);
  const style = TONE_VARS[tone];
  const text = label ?? prettyStatus(status);

  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.75,
        px: 1.25,
        py: 0.375,
        borderRadius: '999px',
        bgcolor: style.bg,
        color: style.color,
        fontSize: '0.75rem', // 12px floor
        fontWeight: 600,
        lineHeight: 1.3,
        whiteSpace: 'nowrap',
        flexShrink: 0,
      }}
    >
      {withDot && <StatusDot tone={tone} size={6} />}
      {text}
    </Box>
  );
}

/**
 * Subtle environment tag shown on items when viewing "All" environments.
 */
export function EnvTag({
  label,
  environment,
}: {
  label: string;
  environment?: string | null;
}) {
  const key = (environment || '').toLowerCase();
  const dotColor =
    key === 'production'
      ? 'var(--wx-accent-text)'
      : key === 'staging'
        ? 'var(--wx-status-amber)'
        : 'var(--wx-text-muted)';

  return (
    <Chip
      size="small"
      variant="outlined"
      label={
        <Stack direction="row" spacing={0.6} alignItems="center">
          <Box
            aria-hidden="true"
            sx={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              bgcolor: dotColor,
              flexShrink: 0,
            }}
          />
          <Typography component="span" sx={{ fontSize: '0.75rem', fontWeight: 500, lineHeight: 1 }}>
            {label}
          </Typography>
        </Stack>
      }
      sx={{
        height: 24,
        borderColor: 'divider',
        bgcolor: 'var(--wx-surface-subtle)',
        '& .MuiChip-label': { px: 1 },
      }}
    />
  );
}

export function CountPill({ children }: { children: ReactNode }) {
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        px: 1,
        py: 0.25,
        borderRadius: '999px',
        bgcolor: 'var(--wx-surface-subtle)',
        color: 'text.secondary',
        fontSize: '0.75rem',
        fontWeight: 600,
        lineHeight: 1.3,
      }}
    >
      {children}
    </Box>
  );
}
