import { Avatar, Button, Stack, Typography } from '@mui/material';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { setThemeMode, type ThemePreference } from '../../app/uiSlice';
import { logoutUser } from '../auth/authSlice';
import { useTopBar } from '../../components/layout/TopBarContext';
import { AppCard, ListRow, SegmentedControl, StatusBadge } from '../../components/ui';
import { useConfirm } from '../../components/common/ConfirmDialog';
import { usePwaInstall } from '../../utils/pwa';

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  support: 'Support',
};

export default function SettingsPage() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { canInstall, promptInstall } = usePwaInstall();
  const user = useSelector((state: RootState) => state.auth.user);
  const themeMode = useSelector((state: RootState) => state.ui.themeMode);

  useTopBar({ title: 'Settings' });

  const initials = (user?.full_name || '?')
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const handleLogout = async () => {
    const ok = await confirm({
      title: 'Log out?',
      message: 'You will need your password and two-factor code to sign back in.',
      confirmLabel: 'Log out',
      destructive: true,
    });
    if (!ok) return;
    await dispatch(logoutUser());
    navigate('/login', { replace: true });
  };

  return (
    <Stack spacing={3}>
      {/* Profile card */}
      <AppCard>
        <Stack direction="row" spacing={2} alignItems="center">
          <Avatar
            sx={{
              width: 48,
              height: 48,
              bgcolor: 'primary.main',
              color: '#FFFFFF',
              fontSize: '1rem',
              fontWeight: 600,
              flexShrink: 0,
            }}
          >
            {initials}
          </Avatar>
          <Stack spacing={0.25} sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle1" noWrap>
              {user?.full_name || 'Admin'}
            </Typography>
            <Typography variant="body2" color="text.secondary" noWrap>
              {user?.email}
            </Typography>
          </Stack>
          {user?.role && (
            <StatusBadge
              tone="neutral"
              label={ROLE_LABELS[user.role] ?? user.role}
            />
          )}
        </Stack>
      </AppCard>

      {/* Appearance */}
      <Stack spacing={1}>
        <Typography variant="subtitle1">Appearance</Typography>
        <SegmentedControl
          ariaLabel="Theme mode"
          fullWidth
          value={themeMode}
          onChange={(val) => dispatch(setThemeMode(val as ThemePreference))}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </Stack>

      {canInstall && (
        <Stack spacing={1}>
          <Typography variant="subtitle1">App</Typography>
          <AppCard padding={0}>
            <ListRow
              title="Install Webryxon Admin"
              subtitle="Add to your home screen or desktop for standalone access"
              leading={<DownloadOutlinedIcon color="primary" fontSize="small" />}
              showChevron
              divider={false}
              onClick={() => void promptInstall()}
            />
          </AppCard>
        </Stack>
      )}

      {/* Account & Security */}
      <Stack spacing={1}>
        <Typography variant="subtitle1">Account</Typography>
        <AppCard padding={0}>
          <ListRow
            title="Security & two-factor authentication"
            subtitle={user?.totp_enabled ? '2FA enabled · Manage password & backup codes' : 'Set up 2FA and manage password'}
            badge={
              <StatusBadge
                tone={user?.totp_enabled ? 'green' : 'amber'}
                label={user?.totp_enabled ? '2FA On' : '2FA Off'}
              />
            }
            showChevron
            divider={false}
            onClick={() => navigate('/security')}
          />
        </AppCard>
      </Stack>

      {/* Global Directory Shortcuts */}
      <Stack spacing={1}>
        <Typography variant="subtitle1">All products directory</Typography>
        <AppCard padding={0}>
          <ListRow
            title="All companies"
            subtitle="Search companies across every server"
            showChevron
            onClick={() => navigate('/users')}
          />
          <ListRow
            title="All plans"
            subtitle="View all mirrored subscription plans"
            showChevron
            onClick={() => navigate('/plans')}
          />
          <ListRow
            title="All subscriptions"
            subtitle="Check active, trial, and expiring plans"
            showChevron
            divider={false}
            onClick={() => navigate('/subscriptions')}
          />
        </AppCard>
      </Stack>

      <Button
        variant="outlined"
        color="error"
        startIcon={<LogoutOutlinedIcon fontSize="small" />}
        onClick={() => void handleLogout()}
        sx={{ alignSelf: { sm: 'flex-start' } }}
      >
        Log out
      </Button>
    </Stack>
  );
}
