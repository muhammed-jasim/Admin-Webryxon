import { BottomNavigation, BottomNavigationAction, Paper } from '@mui/material';
import MoreHorizOutlinedIcon from '@mui/icons-material/MoreHorizOutlined';
import { useLocation, useNavigate } from 'react-router-dom';
import type { NavItem } from '../../config/navigation';
import { BRAND_GRADIENT_SOFT } from '../../theme/theme';

/** Floating glass pill bottom bar (mobile): thumb-friendly, safe-area aware. */
export default function BottomNav({
  primaryItems,
  onOpenMore,
  moreOpen,
}: {
  primaryItems: NavItem[];
  onOpenMore: () => void;
  moreOpen: boolean;
}) {
  const location = useLocation();
  const navigate = useNavigate();

  const matchedItem = primaryItems.find((item) => location.pathname.startsWith(item.path));
  const activeValue = moreOpen ? 'more' : matchedItem?.path || false;

  const handleChange = (_: unknown, newValue: string) => {
    if (newValue === 'more') {
      onOpenMore();
      return;
    }
    navigate(newValue);
  };

  const actionSx = {
    minWidth: 0,
    maxWidth: 'none',
    flex: 1,
    px: 0.25,
    py: 0.5,
    color: 'text.secondary',
    transition: 'color 160ms ease',
    '& .MuiBottomNavigationAction-iconWrapper': {
      borderRadius: 999,
      padding: '3px 10px',
      transition: 'all 180ms ease',
    },
    '&.Mui-selected': {
      color: 'text.primary',
      '& .MuiBottomNavigationAction-iconWrapper': {
        background: BRAND_GRADIENT_SOFT,
        boxShadow: 'inset 0 0 0 1px rgba(31,102,90,0.35)',
      },
      '& .MuiBottomNavigationAction-label': { fontWeight: 600 },
    },
    '& .MuiBottomNavigationAction-label': { fontWeight: 500, fontSize: '0.6875rem' },
  };

  return (
    <Paper
      elevation={0}
      sx={{
        display: { xs: 'block', md: 'none' },
        position: 'fixed',
        left: 12,
        right: 12,
        bottom: 'calc(12px + var(--safe-area-bottom))',
        zIndex: (theme) => theme.zIndex.appBar,
        borderRadius: 999,
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: (t) => (t.palette.mode === 'dark' ? 'rgba(16,20,19,0.92)' : 'rgba(255,255,255,0.94)'),
        backdropFilter: 'blur(18px) saturate(1.6)',
        WebkitBackdropFilter: 'blur(18px) saturate(1.6)',
        boxShadow: (t) => (t.palette.mode === 'dark' ? '0 16px 40px rgba(0,0,0,0.6)' : '0 16px 40px rgba(31,102,90,0.18)'),
        overflow: 'hidden',
      }}
    >
      <BottomNavigation
        showLabels
        value={activeValue}
        onChange={handleChange}
        sx={{ height: 62, bgcolor: 'transparent' }}
      >
        {primaryItems.slice(0, 4).map((item) => {
          const Icon = item.icon;
          return (
            <BottomNavigationAction
              key={item.key}
              label={item.mobileLabel ?? item.label}
              value={item.path}
              icon={<Icon fontSize="small" />}
              sx={actionSx}
            />
          );
        })}
        <BottomNavigationAction
          label="More"
          value="more"
          icon={<MoreHorizOutlinedIcon fontSize="small" />}
          sx={actionSx}
        />
      </BottomNavigation>
    </Paper>
  );
}
