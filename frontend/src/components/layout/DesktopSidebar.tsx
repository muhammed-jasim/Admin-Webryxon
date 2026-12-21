import { Avatar, Box, Stack, Tooltip, Typography } from '@mui/material';
import { useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import type { RootState } from '../../app/store';
import { getAccessibleNavItems, isNavItemActive } from '../../config/navigation';
import logoUrl from '../../assets/webryxon-logo.png';

export const RAIL_WIDTH = 84;

/**
 * Slim desktop side rail (>= md): replaces heavy sidebar with calm navigation rail
 * matching the 4 mobile bottom bar items.
 */
export default function DesktopSidebar() {
  const user = useSelector((state: RootState) => state.auth.user);
  const location = useLocation();
  const navigate = useNavigate();
  const items = getAccessibleNavItems(user);

  const initials = (user?.full_name || '?')
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <Box
      component="aside"
      aria-label="Primary navigation"
      sx={{
        display: { xs: 'none', md: 'flex' },
        flexDirection: 'column',
        alignItems: 'center',
        width: RAIL_WIDTH,
        flexShrink: 0,
        position: 'sticky',
        top: 0,
        height: '100vh',
        py: 2,
        px: 1,
        bgcolor: 'background.paper',
        borderRight: '1px solid',
        borderColor: 'divider',
        zIndex: (t) => t.zIndex.appBar,
      }}
    >
      <Tooltip title="Webryxon Admin" placement="right">
        <Box
          component="button"
          type="button"
          onClick={() => navigate('/dashboard')}
          sx={{
            appearance: 'none',
            border: 'none',
            bgcolor: 'transparent',
            p: 0,
            cursor: 'pointer',
            borderRadius: '12px',
            mb: 3,
          }}
        >
          <Box
            component="img"
            src={logoUrl}
            alt="Webryxon Admin"
            sx={{ width: 40, height: 40, borderRadius: '12px', display: 'block' }}
          />
        </Box>
      </Tooltip>

      <Stack spacing={1} sx={{ flex: 1, width: '100%', alignItems: 'center' }}>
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
                width: '100%',
                minHeight: 56,
                py: 0.75,
                px: 0.5,
                borderRadius: '12px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.5,
                color: active ? 'var(--wx-accent-text)' : 'text.secondary',
                fontFamily: 'inherit',
                transition: 'background-color 140ms ease, color 140ms ease',
                '&:hover': { bgcolor: 'action.hover', color: active ? 'var(--wx-accent-text)' : 'text.primary' },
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
                }}
              >
                <Icon sx={{ fontSize: 20 }} />
              </Box>
              <Typography
                component="span"
                noWrap
                sx={{
                  fontSize: '0.75rem',
                  fontWeight: active ? 600 : 500,
                  lineHeight: 1.2,
                }}
              >
                {item.label}
              </Typography>
            </Box>
          );
        })}
      </Stack>

      {user && (
        <Tooltip title={`${user.full_name} · Settings`} placement="right">
          <Box
            component="button"
            type="button"
            onClick={() => navigate('/settings')}
            aria-label="Open settings"
            sx={{
              appearance: 'none',
              border: 'none',
              bgcolor: 'transparent',
              p: 0.5,
              cursor: 'pointer',
              borderRadius: '50%',
            }}
          >
            <Avatar
              sx={{
                width: 36,
                height: 36,
                bgcolor: 'primary.main',
                color: '#FFFFFF',
                fontSize: '0.875rem',
                fontWeight: 600,
              }}
            >
              {initials}
            </Avatar>
          </Box>
        </Tooltip>
      )}
    </Box>
  );
}
