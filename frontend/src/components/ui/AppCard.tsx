import type { ReactNode } from 'react';
import { Card, type SxProps, type Theme } from '@mui/material';

interface AppCardProps {
  children: ReactNode;
  onClick?: () => void;
  padding?: number | string;
  sx?: SxProps<Theme>;
}

/**
 * Reusable calm container card: 16px radius, 1px subtle border, optional tap target.
 */
export default function AppCard({ children, onClick, padding = 2, sx }: AppCardProps) {
  return (
    <Card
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
        p: padding,
        borderRadius: '16px',
        ...(onClick && {
          cursor: 'pointer',
          transition: 'border-color 150ms ease, background-color 150ms ease',
          '&:hover': { borderColor: 'primary.light' },
          '&:active': { bgcolor: 'action.hover' },
        }),
        ...sx,
      }}
    >
      {children}
    </Card>
  );
}
