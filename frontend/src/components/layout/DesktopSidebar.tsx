import {
  Avatar,
  Box,
  Divider,
  Drawer,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import { useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import type { RootState } from '../../app/store';
import { getAccessibleNavItems } from '../../config/navigation';
import { BRAND_GRADIENT, BRAND_GRADIENT_SOFT } from '../../theme/theme';
import logoUrl from '../../assets/webryxon-logo.png';

export const DRAWER_WIDTH = 264;
export const DRAWER_COLLAPSED_WIDTH = 76;

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  support: 'Support',
};

export function BrandHeader({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ px: collapsed ? 1.25 : 2, py: 2, minWidth: 0 }}>
      <Box
        component="img"
        src={logoUrl}
        alt="Webryxon"
        sx={{
          width: 40,
          height: 40,
          borderRadius: 2.5,
          display: 'block',
          flexShrink: 0,
          boxShadow: '0 8px 22px rgba(31,102,90,0.45)',
        }}
      />
      {!collapsed && (
        <Stack spacing={0} sx={{ minWidth: 0 }}>
          <Typography variant="subtitle1" noWrap sx={{ lineHeight: 1.2, fontWeight: 700 }}>
            Webryxon Admin
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap>
            Master control center
          </Typography>
        </Stack>
      )}
    </Stack>
  );
}

export function NavContent({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const user = useSelector((state: RootState) => state.auth.user);
  const location = useLocation();
  const navigate = useNavigate();
  const items = getAccessibleNavItems(user);
  const sections: string[] = [];
  for (const item of items) {
    if (!sections.includes(item.section)) sections.push(item.section);
  }

  return (
    <Box sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden' }}>
      {sections.map((section) => (
        <Box key={section}>
          {!collapsed && (
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ px: 2.75, pt: 1.75, pb: 0.75, display: 'block', fontWeight: 600, letterSpacing: '0.08em' }}
            >
              {section.toUpperCase()}
            </Typography>
          )}
          {collapsed && <Divider sx={{ mx: 2, mt: 1.5, mb: 0.5 }} />}
          <List sx={{ px: collapsed ? 1 : 1.5, py: 0.5 }} disablePadding>
            {items
              .filter((item) => item.section === section)
              .map((item) => {
                const Icon = item.icon;
                const active = location.pathname.startsWith(item.path);
                const button = (
                  <ListItemButton
                    key={item.key}
                    selected={active}
                    onClick={() => {
                      navigate(item.path);
                      onNavigate?.();
                    }}
                    sx={{
                      mb: 0.5,
                      borderRadius: 2.5,
                      justifyContent: collapsed ? 'center' : 'flex-start',
                      color: active ? 'text.primary' : 'text.secondary',
                      transition: 'all 160ms ease',
                      ...(active && {
                        background: BRAND_GRADIENT_SOFT,
                        '&:hover': { background: BRAND_GRADIENT_SOFT },
                        boxShadow: 'inset 0 0 0 1px rgba(31,102,90,0.35)',
                      }),
                      '&:hover': { color: 'primary.main', transform: collapsed ? 'none' : 'translateX(2px)' },
                    }}
                  >
                    <ListItemIcon
                      sx={{ minWidth: collapsed ? 0 : 38, color: active ? 'text.primary' : 'text.secondary', justifyContent: 'center' }}
                    >
                      <Icon fontSize="small" />
                    </ListItemIcon>
                    {!collapsed && (
                      <ListItemText
                        primary={item.label}
                        primaryTypographyProps={{ noWrap: true, fontWeight: active ? 600 : 500, fontSize: '0.875rem' }}
                      />
                    )}
                  </ListItemButton>
                );
                return collapsed ? (
                  <Tooltip key={item.key} title={item.label} placement="right" arrow>
                    {button}
                  </Tooltip>
                ) : (
                  button
                );
              })}
          </List>
        </Box>
      ))}
    </Box>
  );
}

export function SidebarUserCard({ collapsed = false }: { collapsed?: boolean }) {
  const user = useSelector((state: RootState) => state.auth.user);
  if (!user) return null;
  const initials = (user.full_name || '?')
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  if (collapsed) {
    return (
      <Box sx={{ py: 1.5, display: 'flex', justifyContent: 'center' }}>
        <Tooltip title={`${user.full_name} · ${ROLE_LABELS[user.role] ?? user.role}`} placement="right" arrow>
          <Avatar sx={{ width: 38, height: 38, background: BRAND_GRADIENT, color: '#ffffff', fontSize: '0.8125rem', fontWeight: 700 }}>
            {initials}
          </Avatar>
        </Tooltip>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 1.5 }}>
      <Stack
        direction="row"
        spacing={1.25}
        alignItems="center"
        sx={{
          p: 1.25,
          borderRadius: 3,
          background: BRAND_GRADIENT_SOFT,
          border: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Avatar sx={{ width: 38, height: 38, background: BRAND_GRADIENT, color: '#ffffff', fontSize: '0.8125rem', fontWeight: 700 }}>
          {initials}
        </Avatar>
        <Stack spacing={0} sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="body2" fontWeight={600} noWrap>
            {user.full_name}
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap>
            {ROLE_LABELS[user.role] ?? user.role}
          </Typography>
        </Stack>
      </Stack>
    </Box>
  );
}

export default function DesktopSidebar({ collapsed }: { collapsed: boolean }) {
  const width = collapsed ? DRAWER_COLLAPSED_WIDTH : DRAWER_WIDTH;
  return (
    <Drawer
      variant="permanent"
      sx={{
        display: { xs: 'none', md: 'block' },
        width,
        flexShrink: 0,
        transition: 'width 200ms ease',
        '& .MuiDrawer-paper': {
          width,
          boxSizing: 'border-box',
          borderRight: '1px solid',
          borderColor: 'divider',
          overflowX: 'hidden',
          transition: 'width 200ms ease',
          display: 'flex',
          flexDirection: 'column',
        },
      }}
    >
      <BrandHeader collapsed={collapsed} />
      <Divider />
      <NavContent collapsed={collapsed} />
      <Divider />
      <SidebarUserCard collapsed={collapsed} />
    </Drawer>
  );
}
