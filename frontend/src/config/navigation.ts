import AppsOutlinedIcon from '@mui/icons-material/AppsOutlined';
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import type { SvgIconComponent } from '@mui/icons-material';
import type { AdminRole, AdminUser } from '../features/auth/authSlice';

export interface NavItem {
  key: string;
  label: string;
  path: string;
  icon: SvgIconComponent;
  roles: AdminRole[];
  matchPrefixes: string[];
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  {
    key: 'home',
    label: 'Home',
    path: '/dashboard',
    icon: HomeOutlinedIcon,
    roles: ['super_admin', 'admin', 'support'],
    matchPrefixes: ['/dashboard'],
  },
  {
    key: 'products',
    label: 'Products',
    path: '/products',
    icon: AppsOutlinedIcon,
    roles: ['super_admin', 'admin', 'support'],
    matchPrefixes: ['/products', '/users', '/plans', '/subscriptions'],
  },
  {
    key: 'activity',
    label: 'Activity',
    path: '/activity',
    icon: HistoryOutlinedIcon,
    roles: ['super_admin', 'admin', 'support'],
    matchPrefixes: ['/activity'],
  },
  {
    key: 'settings',
    label: 'Settings',
    path: '/settings',
    icon: SettingsOutlinedIcon,
    roles: ['super_admin', 'admin', 'support'],
    matchPrefixes: ['/settings', '/security'],
  },
];

export function getAccessibleNavItems(user: AdminUser | null): NavItem[] {
  if (!user) return [];
  return PRIMARY_NAV_ITEMS.filter((item) => item.roles.includes(user.role));
}

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  return item.matchPrefixes.some((prefix) => pathname.startsWith(prefix));
}
