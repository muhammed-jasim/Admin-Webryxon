import AppsOutlinedIcon from '@mui/icons-material/AppsOutlined';
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined';
import PeopleOutlinedIcon from '@mui/icons-material/PeopleOutlined';
import SecurityOutlinedIcon from '@mui/icons-material/SecurityOutlined';
import type { SvgIconComponent } from '@mui/icons-material';
import type { AdminRole, AdminUser } from '../features/auth/authSlice';

/**
 * Central navigation definition (ported pattern from ERP `config/navigation.js`):
 * one MUI Outlined icon set, role visibility, mobile-primary flags.
 * Business modules are appended here as each step lands.
 */
export interface NavItem {
  key: string;
  label: string;
  /** Shorter label for the 5-slot mobile pill nav (avoids truncation). */
  mobileLabel?: string;
  path: string;
  icon: SvgIconComponent;
  roles: AdminRole[];
  mobilePrimary: boolean;
  /** Sidebar group heading this item renders under. */
  section: string;
}

export const NAV_ITEMS: NavItem[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    mobileLabel: 'Home',
    path: '/dashboard',
    icon: DashboardOutlinedIcon,
    roles: ['super_admin', 'admin', 'support'],
    mobilePrimary: true,
    section: 'Overview',
  },
  {
    key: 'users',
    label: 'Users',
    path: '/users',
    icon: PeopleOutlinedIcon,
    roles: ['super_admin', 'admin', 'support'],
    mobilePrimary: true,
    section: 'Manage',
  },
  {
    key: 'products',
    label: 'Products',
    path: '/products',
    icon: AppsOutlinedIcon,
    roles: ['super_admin', 'admin', 'support'],
    mobilePrimary: true,
    section: 'Manage',
  },
  {
    key: 'security',
    label: 'Security',
    path: '/security',
    icon: SecurityOutlinedIcon,
    roles: ['super_admin', 'admin', 'support'],
    mobilePrimary: true,
    section: 'Account',
  },
];

export function getAccessibleNavItems(user: AdminUser | null): NavItem[] {
  if (!user) return [];
  return NAV_ITEMS.filter((item) => item.roles.includes(user.role));
}
