import type { ReactNode } from 'react';
import { Fab } from '@mui/material';

/**
 * Primary Floating Action Button positioned above the mobile bottom bar
 * and in the bottom-right corner on desktop.
 */
export default function FabButton({
  icon,
  label,
  onClick,
  ariaLabel,
}: {
  icon: ReactNode;
  label?: string;
  onClick: () => void;
  ariaLabel: string;
}) {
  return (
    <Fab
      color="primary"
      variant={label ? 'extended' : 'circular'}
      aria-label={ariaLabel}
      onClick={onClick}
      sx={{
        position: 'fixed',
        right: { xs: 16, md: 28 },
        bottom: { xs: 'calc(80px + var(--safe-area-bottom))', md: 28 },
        zIndex: (t) => t.zIndex.appBar + 2,
        minHeight: 52,
        px: label ? 2.25 : 0,
        borderRadius: label ? '16px' : '50%',
        textTransform: 'none',
        fontWeight: 600,
        fontSize: '0.875rem',
        boxShadow: '0 6px 20px rgba(31, 102, 90, 0.28)',
      }}
    >
      {icon}
      {label && <span style={{ marginLeft: 8 }}>{label}</span>}
    </Fab>
  );
}
