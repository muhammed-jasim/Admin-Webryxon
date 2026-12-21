import { Box, Typography } from '@mui/material';
import { useLocation, useNavigate } from 'react-router-dom';
import { isNavItemActive, type NavItem } from '../../config/navigation';

/**
 * Mobile bottom navigation bar:
 * - 4 primary items (Home, Products, Activity, Settings).
 * - >= 44px tap targets, 12px minimum label font size, safe-area aware.
 */
export default function BottomNav({ items }: { items: NavItem[] }) {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <Box
      component="nav"
      aria-label="Primary navigation"
      sx={{
        display: { xs: 'flex', md: 'none' },
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: (t) => t.zIndex.appBar,
        bgcolor: 'background.paper',
        borderTop: '1px solid',
        borderColor: 'divider',
        pb: 'var(--safe-area-bottom)',
        px: 1,
      }}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = isNavItemActive(item, location.pathname);
        return (
          <Box
            key={item.key}
            component="button"
            type="button"
            onClick={() => navigate(item.path)}
            aria-current={active ? 'page' : undefined}
            sx={{
              appearance: 'none',
              border: 'none',
              bgcolor: 'transparent',
              cursor: 'pointer',
              flex: 1,
              minWidth: 0,
              minHeight: 60,
              py: 0.75,
              px: 0.5,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 0.5,
              color: active ? 'var(--wx-accent-text)' : 'text.secondary',
              fontFamily: 'inherit',
              transition: 'color 140ms ease',
              '&:focus-visible': {
                outline: '2px solid var(--wx-accent-text)',
                outlineOffset: -2,
                borderRadius: '12px',
              },
            }}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 48,
                height: 28,
                borderRadius: '999px',
                bgcolor: active ? 'var(--wx-accent-soft)' : 'transparent',
                transition: 'background-color 140ms ease',
              }}
            >
              <Icon sx={{ fontSize: 20 }} />
            </Box>
            <Typography
              component="span"
              noWrap
              sx={{
                fontSize: '0.75rem', // 12px floor
                fontWeight: active ? 600 : 500,
                lineHeight: 1.2,
                maxWidth: '100%',
              }}
            >
              {item.label}
            </Typography>
          </Box>
        );
      })}
    </Box>
  );
}
