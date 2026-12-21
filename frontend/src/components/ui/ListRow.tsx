import type { ReactNode } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import ChevronRightOutlinedIcon from '@mui/icons-material/ChevronRightOutlined';

export interface ListRowProps {
  title: ReactNode;
  subtitle?: ReactNode;
  leading?: ReactNode;
  badge?: ReactNode;
  tag?: ReactNode;
  trailingAction?: ReactNode;
  onClick?: () => void;
  showChevron?: boolean;
  divider?: boolean;
}

/**
 * Minimal list row:
 * - At most title, 1 line supporting text, and status badge (+ optional env tag).
 * - Min 56px height (comfortable >=44px tap target).
 * - Long text truncates cleanly with ellipsis.
 */
export default function ListRow({
  title,
  subtitle,
  leading,
  badge,
  tag,
  trailingAction,
  onClick,
  showChevron = false,
  divider = true,
}: ListRowProps) {
  return (
    <Box
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        minHeight: 60,
        px: 2,
        py: 1.25,
        borderBottom: divider ? '1px solid' : 'none',
        borderColor: 'divider',
        ...(onClick && {
          cursor: 'pointer',
          transition: 'background-color 140ms ease',
          '&:hover': { bgcolor: 'action.hover' },
          '&:active': { bgcolor: 'action.selected' },
        }),
      }}
    >
      {leading && <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center' }}>{leading}</Box>}

      <Stack spacing={0.25} sx={{ flex: 1, minWidth: 0 }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          <Typography
            variant="subtitle2"
            noWrap
            sx={{ fontWeight: 600, fontSize: '0.9375rem', lineHeight: 1.35, minWidth: 0 }}
          >
            {title}
          </Typography>
          {tag && <Box sx={{ flexShrink: 0 }}>{tag}</Box>}
        </Stack>
        {subtitle && (
          <Typography
            variant="body2"
            color="text.secondary"
            noWrap
            sx={{ fontSize: '0.875rem', lineHeight: 1.35 }}
          >
            {subtitle}
          </Typography>
        )}
      </Stack>

      {(badge || trailingAction || (onClick && showChevron)) && (
        <Stack
          direction="row"
          spacing={0.75}
          alignItems="center"
          sx={{ flexShrink: 0 }}
          onClick={trailingAction ? (e) => e.stopPropagation() : undefined}
        >
          {badge}
          {trailingAction}
          {onClick && showChevron && !trailingAction && (
            <ChevronRightOutlinedIcon sx={{ color: 'text.secondary', fontSize: 20 }} />
          )}
        </Stack>
      )}
    </Box>
  );
}
