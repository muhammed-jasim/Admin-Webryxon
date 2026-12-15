import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppBar,
  Avatar,
  Badge,
  Box,
  Button,
  Chip,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Toolbar,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import MenuOutlinedIcon from '@mui/icons-material/MenuOutlined';
import MenuOpenOutlinedIcon from '@mui/icons-material/MenuOpenOutlined';
import NotificationsOutlinedIcon from '@mui/icons-material/NotificationsOutlined';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import SecurityOutlinedIcon from '@mui/icons-material/SecurityOutlined';
import SettingsBrightnessOutlinedIcon from '@mui/icons-material/SettingsBrightnessOutlined';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { getAccessibleNavItems } from '../../config/navigation';
import { setThemeMode, toggleSidebarCollapsed, type ThemePreference } from '../../app/uiSlice';
import { logoutUser } from '../../features/auth/authSlice';
import { useConfirm } from '../common/ConfirmDialog';
import DesktopSidebar, { BrandHeader, NavContent, SidebarUserCard } from './DesktopSidebar';
import BottomNav from './BottomNav';
import CommandPalette from './CommandPalette';
import MoreDrawer from './MoreDrawer';
import ProductSwitcher from './ProductSwitcher';
import api from '../../services/api';
import { BRAND_GRADIENT } from '../../theme/theme';
import { formatRelative, prettyStatus } from '../../utils/format';
import type { DashboardStats } from '../../types/api';

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  support: 'Support',
};

export default function AppShell() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const location = useLocation();
  const confirm = useConfirm();
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notifAnchor, setNotifAnchor] = useState<HTMLElement | null>(null);
  const [recentActivity, setRecentActivity] = useState<DashboardStats['recent_activity']>([]);
  const accountBtnRef = useRef<HTMLButtonElement>(null);
  const themeBtnRef = useRef<HTMLButtonElement>(null);

  const loadRecentActivity = useCallback(async () => {
    try {
      const res = await api.get<DashboardStats>('/dashboard/stats/');
      setRecentActivity(res.data.recent_activity ?? []);
    } catch {
      // Bell is decorative when stats are unreachable; dashboard shows the error.
    }
  }, []);

  useEffect(() => {
    void loadRecentActivity();
  }, [loadRecentActivity]);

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

  const user = useSelector((state: RootState) => state.auth.user);
  const sidebarCollapsed = useSelector((state: RootState) => state.ui.sidebarCollapsed);
  const themeMode = useSelector((state: RootState) => state.ui.themeMode);

  const navItems = useMemo(() => getAccessibleNavItems(user), [user]);
  const primaryMobileItems = useMemo(() => navItems.filter((item) => item.mobilePrimary), [navItems]);
  const currentNav = navItems.find((item) => location.pathname.startsWith(item.path));

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    const ok = await confirm({
      title: 'Log out?',
      message: 'You will need to sign in again with your password and two-factor code.',
      confirmLabel: 'Log out',
    });
    if (!ok) return;
    await dispatch(logoutUser());
    navigate('/login', { replace: true });
  };

  const handleThemeChange = (mode: ThemePreference) => {
    dispatch(setThemeMode(mode));
    setThemeMenuOpen(false);
  };

  const initials = (user?.full_name || '?')
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
      <DesktopSidebar collapsed={sidebarCollapsed} />

      {/* Mobile temporary drawer */}
      <Drawer
        variant="temporary"
        open={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        sx={{
          display: { xs: 'block', md: 'none' },
          '& .MuiDrawer-paper': {
            width: 'min(84vw, 300px)',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
          },
        }}
      >
        <BrandHeader />
        <NavContent onNavigate={() => setMobileNavOpen(false)} />
        <SidebarUserCard />
      </Drawer>

      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          minHeight: '100vh',
        }}
      >
        {/* Sticky app bar at every breakpoint (spec) */}
        <AppBar
          position="sticky"
          color="inherit"
          elevation={0}
          sx={{
            top: 0,
            // Below modal drawers (zIndex.drawer) so the mobile drawer fully covers the bar.
            zIndex: (t) => t.zIndex.appBar,
            bgcolor: (t) => alpha(t.palette.background.paper, t.palette.mode === 'dark' ? 0.8 : 0.88),
            backdropFilter: 'blur(16px) saturate(1.6)',
            WebkitBackdropFilter: 'blur(16px) saturate(1.6)',
            borderBottom: '1px solid',
            borderColor: 'divider',
            pt: 'var(--safe-area-top)',
          }}
        >
          <Toolbar sx={{ minHeight: { xs: 52, md: 56 }, px: { xs: 1, md: 2.5 }, gap: 1 }}>
            <IconButton
              aria-label="Open navigation"
              onClick={() => setMobileNavOpen(true)}
              sx={{ display: { xs: 'inline-flex', md: 'none' } }}
            >
              <MenuOutlinedIcon fontSize="small" />
            </IconButton>
            <IconButton
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => dispatch(toggleSidebarCollapsed())}
              sx={{ display: { xs: 'none', md: 'inline-flex' } }}
            >
              <MenuOpenOutlinedIcon
                fontSize="small"
                sx={{ transform: sidebarCollapsed ? 'rotate(180deg)' : 'none', transition: 'transform 200ms ease' }}
              />
            </IconButton>

            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              sx={{ flex: 1, minWidth: 0, display: { xs: 'none', sm: 'flex' } }}
            >
              {/* Title hidden on xs: page headers carry the title, and the
                  switcher/avatar need the width (was truncating both). Hiding
                  the whole stack (not just the text) stops its flex spacer
                  from squeezing the product switcher on phones. */}
              <Typography variant="subtitle1" fontWeight={600} noWrap>
                {currentNav?.label || 'Webryxon Admin'}
              </Typography>
            </Stack>

            <Button
              variant="outlined"
              color="inherit"
              startIcon={<SearchOutlinedIcon fontSize="small" />}
              endIcon={
                <Chip
                  label="⌘K"
                  size="small"
                  sx={{ height: 20, fontSize: '0.6875rem', ml: 1, display: { lg: 'inline-flex', md: 'none' } }}
                />
              }
              onClick={() => setPaletteOpen(true)}
              sx={{
                display: { xs: 'none', md: 'inline-flex' },
                justifyContent: 'flex-start',
                width: { md: 190, lg: 240 },
                color: 'text.secondary',
                borderColor: 'divider',
                textTransform: 'none',
                fontWeight: 400,
                flexShrink: 1,
                minWidth: 0,
              }}
            >
              Search…
            </Button>

            <ProductSwitcher />

            <IconButton
              aria-label="Notifications"
              onClick={(e) => {
                setNotifAnchor(e.currentTarget);
                void loadRecentActivity();
              }}
              sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
            >
              <Badge color="error" variant="dot" invisible={recentActivity.length === 0}>
                <NotificationsOutlinedIcon fontSize="small" />
              </Badge>
            </IconButton>
            <Menu
              anchorEl={notifAnchor}
              open={Boolean(notifAnchor)}
              onClose={() => setNotifAnchor(null)}
              anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
              slotProps={{ paper: { sx: { width: 340, maxWidth: '92vw', maxHeight: 420, overflowY: 'auto' } } }}
            >
              <Stack sx={{ px: 2, py: 1.25 }}>
                <Typography variant="subtitle2">Recent activity</Typography>
              </Stack>
              <Divider />
              {recentActivity.length === 0 ? (
                <MenuItem disabled>No recent activity</MenuItem>
              ) : (
                <List disablePadding>
                  {recentActivity.slice(0, 8).map((entry) => (
                    <ListItem key={entry.id} divider sx={{ px: 2 }}>
                      <ListItemText
                        primary={prettyStatus(entry.action.replace(/\./g, ' '))}
                        secondary={`${entry.actor_email || 'System'} · ${formatRelative(entry.created_at)}`}
                        primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}
                        secondaryTypographyProps={{ noWrap: true }}
                      />
                    </ListItem>
                  ))}
                </List>
              )}
              <Divider />
              <MenuItem
                onClick={() => {
                  setNotifAnchor(null);
                  navigate('/dashboard');
                }}
                sx={{ justifyContent: 'center', color: 'primary.main', fontWeight: 600 }}
              >
                Open dashboard
              </MenuItem>
            </Menu>

            <IconButton
              ref={themeBtnRef}
              aria-label="Theme"
              onClick={() => setThemeMenuOpen((prev) => !prev)}
            >
              {themeMode === 'dark' ? (
                <DarkModeOutlinedIcon fontSize="small" />
              ) : themeMode === 'light' ? (
                <LightModeOutlinedIcon fontSize="small" />
              ) : (
                <SettingsBrightnessOutlinedIcon fontSize="small" />
              )}
            </IconButton>
            <Menu
              anchorEl={themeBtnRef.current}
              open={themeMenuOpen}
              onClose={() => setThemeMenuOpen(false)}
              anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            >
              <MenuItem selected={themeMode === 'light'} onClick={() => handleThemeChange('light')}>
                <ListItemIcon>
                  <LightModeOutlinedIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText>Light</ListItemText>
              </MenuItem>
              <MenuItem selected={themeMode === 'dark'} onClick={() => handleThemeChange('dark')}>
                <ListItemIcon>
                  <DarkModeOutlinedIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText>Dark</ListItemText>
              </MenuItem>
              <MenuItem selected={themeMode === 'system'} onClick={() => handleThemeChange('system')}>
                <ListItemIcon>
                  <SettingsBrightnessOutlinedIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText>System</ListItemText>
              </MenuItem>
            </Menu>

            {user?.role && (
              <Chip
                label={ROLE_LABELS[user.role] ?? user.role}
                variant="outlined"
                sx={{ display: { xs: 'none', md: 'inline-flex' } }}
              />
            )}

            <IconButton ref={accountBtnRef} aria-label="Account menu" onClick={() => setAccountMenuOpen((v) => !v)} sx={{ p: 0.5 }}>
              <Avatar sx={{ width: 34, height: 34, background: BRAND_GRADIENT, color: '#ffffff', fontSize: '0.8125rem', fontWeight: 700 }}>
                {initials}
              </Avatar>
            </IconButton>
            <Menu
              anchorEl={accountBtnRef.current}
              open={accountMenuOpen}
              onClose={() => setAccountMenuOpen(false)}
              anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            >
              <Stack sx={{ px: 2, py: 1 }}>
                <Typography variant="subtitle2" noWrap>
                  {user?.full_name}
                </Typography>
                <Typography variant="caption" color="text.secondary" noWrap>
                  {user?.email}
                </Typography>
              </Stack>
              <MenuItem
                onClick={() => {
                  setAccountMenuOpen(false);
                  navigate('/security');
                }}
              >
                <ListItemIcon>
                  <SecurityOutlinedIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText>Security &amp; 2FA</ListItemText>
              </MenuItem>
              <MenuItem onClick={handleLogout}>
                <ListItemIcon>
                  <LogoutOutlinedIcon fontSize="small" color="error" />
                </ListItemIcon>
                <ListItemText primaryTypographyProps={{ color: 'error.main' }}>Log out</ListItemText>
              </MenuItem>
            </Menu>
          </Toolbar>
        </AppBar>

        <Box
          component="main"
          sx={{
            flex: 1,
            width: '100%',
            minWidth: 0,
            maxWidth: 1440,
            mx: 'auto',
            p: { xs: 1.5, md: 3 },
            pb: { xs: 'calc(96px + var(--safe-area-bottom))', md: 3 },
          }}
        >
          <Box
            key={location.pathname}
            sx={{
              animation: 'wxPageIn 280ms cubic-bezier(0.22, 1, 0.36, 1) both',
              '@keyframes wxPageIn': {
                from: { opacity: 0, transform: 'translateY(10px)' },
                to: { opacity: 1, transform: 'none' },
              },
            }}
          >
            <Outlet />
          </Box>
        </Box>
      </Box>

      <BottomNav primaryItems={primaryMobileItems} onOpenMore={() => setMoreOpen(true)} moreOpen={moreOpen} />
      <MoreDrawer open={moreOpen} onClose={() => setMoreOpen(false)} onLogout={() => void handleLogout()} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </Box>
  );
}
