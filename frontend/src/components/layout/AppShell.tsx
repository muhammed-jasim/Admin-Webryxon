import { useEffect, useMemo, useState } from 'react';
import { AppBar, Box, IconButton, Stack, Toolbar, Typography } from '@mui/material';
import ArrowBackOutlinedIcon from '@mui/icons-material/ArrowBackOutlined';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import type { RootState } from '../../app/store';
import { getAccessibleNavItems } from '../../config/navigation';
import DesktopSidebar from './DesktopSidebar';
import BottomNav from './BottomNav';
import CommandPalette from './CommandPalette';
import { TopBarProvider, useTopBarState } from './TopBarContext';

const ROOT_ROUTES = ['/dashboard', '/products', '/activity', '/settings'];

function getDefaultTitle(pathname: string): string {
  if (pathname.startsWith('/dashboard')) return 'Home';
  if (pathname.startsWith('/products')) return 'Products';
  if (pathname.startsWith('/activity')) return 'Activity';
  if (pathname.startsWith('/settings')) return 'Settings';
  if (pathname.startsWith('/security')) return 'Security';
  if (pathname.startsWith('/users/')) return 'Company';
  if (pathname.startsWith('/users')) return 'Companies';
  if (pathname.startsWith('/plans/')) return 'Plan';
  if (pathname.startsWith('/plans')) return 'Plans';
  if (pathname.startsWith('/subscriptions')) return 'Subscriptions';
  return 'Webryxon Admin';
}

function AppShellContent() {
  const navigate = useNavigate();
  const location = useLocation();
  const topBar = useTopBarState();
  const [paletteOpen, setPaletteOpen] = useState(false);

  const user = useSelector((state: RootState) => state.auth.user);
  const navItems = useMemo(() => getAccessibleNavItems(user), [user]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const isRootScreen = ROOT_ROUTES.includes(location.pathname);
  const showBack = !isRootScreen || topBar.backTo !== undefined;
  const pageTitle = topBar.title || getDefaultTitle(location.pathname);

  const handleBack = () => {
    if (typeof topBar.backTo === 'string') {
      navigate(topBar.backTo);
    } else if (typeof topBar.backTo === 'number') {
      navigate(topBar.backTo);
    } else if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/dashboard');
    }
  };

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
      <DesktopSidebar />

      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          minHeight: '100vh',
        }}
      >
        {/* Compact sticky top app bar */}
        <AppBar
          position="sticky"
          color="inherit"
          elevation={0}
          sx={{
            top: 0,
            zIndex: (t) => t.zIndex.appBar,
            bgcolor: 'background.paper',
            borderBottom: '1px solid',
            borderColor: 'divider',
            pt: 'var(--safe-area-top)',
          }}
        >
          <Toolbar
            sx={{
              minHeight: 56,
              px: { xs: 1.5, sm: 2.5 },
              gap: 1,
              maxWidth: 1080,
              width: '100%',
              mx: 'auto',
            }}
          >
            {showBack && (
              <IconButton
                aria-label="Go back"
                onClick={handleBack}
                edge="start"
                sx={{ color: 'text.primary', ml: -0.5 }}
              >
                <ArrowBackOutlinedIcon />
              </IconButton>
            )}

            <Stack spacing={0} sx={{ flex: 1, minWidth: 0 }}>
              <Typography
                variant="h6"
                noWrap
                sx={{ fontSize: '1.0625rem', fontWeight: 600, lineHeight: 1.25 }}
              >
                {pageTitle}
              </Typography>
              {topBar.subtitle && (
                <Typography variant="caption" color="text.secondary" noWrap>
                  {topBar.subtitle}
                </Typography>
              )}
            </Stack>

            <Stack direction="row" spacing={0.5} alignItems="center" sx={{ flexShrink: 0 }}>
              {topBar.rightAction}
              <IconButton
                aria-label="Quick search"
                onClick={() => setPaletteOpen(true)}
                sx={{ display: { xs: 'none', md: 'inline-flex' }, color: 'text.secondary' }}
              >
                <SearchOutlinedIcon />
              </IconButton>
            </Stack>
          </Toolbar>
        </AppBar>

        <Box
          component="main"
          sx={{
            flex: 1,
            width: '100%',
            minWidth: 0,
            maxWidth: 1080,
            mx: 'auto',
            px: { xs: 2, sm: 3 },
            pt: { xs: 2, sm: 3 },
            pb: { xs: 'calc(88px + var(--safe-area-bottom))', md: 4 },
          }}
        >
          <Outlet />
        </Box>
      </Box>

      <BottomNav items={navItems} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </Box>
  );
}

export default function AppShell() {
  return (
    <TopBarProvider>
      <AppShellContent />
    </TopBarProvider>
  );
}
