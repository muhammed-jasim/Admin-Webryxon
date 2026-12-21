import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, Stack, Typography } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { fetchMe } from './authSlice';
import { showSnackbar } from '../../app/uiSlice';
import api, { extractErrorMessage, setAccessToken } from '../../services/api';
import { useTopBar } from '../../components/layout/TopBarContext';
import { AppCard, BottomSheet, FormField, ListRow, StatusBadge } from '../../components/ui';
import { useConfirm } from '../../components/common/ConfirmDialog';
import BackupCodesList from './BackupCodesList';
import { LoadingView } from '../../components/common/StateViews';

interface TwoFaStatus {
  enabled: boolean;
  confirmed_at: string | null;
  backup_codes_remaining: number;
  required_by_policy: boolean;
}

export default function SecurityPage() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const user = useSelector((state: RootState) => state.auth.user);

  const [status, setStatus] = useState<TwoFaStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Sheets
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [regenOpen, setRegenOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  // Forms
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changing, setChanging] = useState(false);

  const [twoFaPassword, setTwoFaPassword] = useState('');
  const [twoFaCode, setTwoFaCode] = useState('');
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const [newBackupCodes, setNewBackupCodes] = useState<string[] | null>(null);

  useTopBar({ title: 'Security', subtitle: user?.email, backTo: '/settings' });

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<TwoFaStatus>('/auth/2fa/status/');
      setStatus(res.data);
      setError(null);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load security status.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handlePasswordChange = async (event: FormEvent) => {
    event.preventDefault();
    setSheetError(null);
    if (newPassword.length < 12) {
      setSheetError('New password must be at least 12 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setSheetError('New passwords do not match.');
      return;
    }
    setChanging(true);
    try {
      const res = await api.post('/auth/password/change/', {
        current_password: currentPassword,
        new_password: newPassword,
      });
      if (res.data.access) setAccessToken(res.data.access);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordOpen(false);
      dispatch(showSnackbar({ message: 'Password updated.', severity: 'success' }));
    } catch (err) {
      setSheetError(extractErrorMessage(err, 'Could not change password.'));
    } finally {
      setChanging(false);
    }
  };

  const handleRegenerate = async (event: FormEvent) => {
    event.preventDefault();
    setTwoFaBusy(true);
    setSheetError(null);
    try {
      const res = await api.post('/auth/2fa/backup-codes/regenerate/', {
        password: twoFaPassword,
        code: twoFaCode.trim(),
      });
      setNewBackupCodes(res.data.backup_codes as string[]);
      setRegenOpen(false);
      setTwoFaPassword('');
      setTwoFaCode('');
      dispatch(showSnackbar({ message: 'New backup codes generated.', severity: 'success' }));
      await loadStatus();
    } catch (err) {
      setSheetError(extractErrorMessage(err, 'Could not regenerate backup codes.'));
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleDisable = async (event: FormEvent) => {
    event.preventDefault();
    setTwoFaBusy(true);
    setSheetError(null);
    try {
      await api.post('/auth/2fa/disable/', { password: twoFaPassword, code: twoFaCode.trim() });
      setDisableOpen(false);
      setTwoFaPassword('');
      setTwoFaCode('');
      dispatch(showSnackbar({ message: 'Two-factor authentication disabled.', severity: 'success' }));
      await dispatch(fetchMe());
      await loadStatus();
    } catch (err) {
      setSheetError(extractErrorMessage(err, 'Could not disable 2FA.'));
    } finally {
      setTwoFaBusy(false);
    }
  };

  const openDisableConfirm = async () => {
    const ok = await confirm({
      title: 'Disable two-factor authentication?',
      scope: user?.email || 'Admin account',
      message: 'Your account will be protected by password only.',
      confirmLabel: 'Disable 2FA',
      destructive: true,
    });
    if (ok) {
      setSheetError(null);
      setDisableOpen(true);
    }
  };

  if (loading && !status) return <LoadingView rows={2} />;

  return (
    <Stack spacing={2.5}>
      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {newBackupCodes && (
        <AppCard>
          <Stack spacing={1.5}>
            <Typography variant="subtitle1">New backup codes</Typography>
            <BackupCodesList codes={newBackupCodes} />
            <Button variant="outlined" onClick={() => setNewBackupCodes(null)}>
              Done — I&apos;ve saved them
            </Button>
          </Stack>
        </AppCard>
      )}

      <AppCard padding={0}>
        <ListRow
          title="Two-factor authentication (TOTP)"
          subtitle={
            status?.enabled
              ? `${status.backup_codes_remaining} backup code(s) remaining`
              : 'Protect your account with an authenticator app'
          }
          badge={
            status ? (
              <StatusBadge
                tone={status.enabled ? 'green' : 'amber'}
                label={status.enabled ? 'Enabled' : 'Not set'}
              />
            ) : undefined
          }
        />
        {!status?.enabled ? (
          <ListRow
            title="Set up 2FA"
            subtitle="Scan QR code with authenticator app"
            showChevron
            divider={false}
            onClick={() => navigate('/security/setup')}
          />
        ) : (
          <>
            <ListRow
              title="Regenerate backup codes"
              subtitle="Create a fresh set of one-time codes"
              showChevron
              divider={!status.required_by_policy}
              onClick={() => {
                setSheetError(null);
                setRegenOpen(true);
              }}
            />
            {!status.required_by_policy && (
              <ListRow
                title="Disable 2FA"
                subtitle="Remove authenticator requirement"
                badge={<StatusBadge tone="red" label="Disable" />}
                divider={false}
                onClick={() => void openDisableConfirm()}
              />
            )}
          </>
        )}
      </AppCard>

      {status?.required_by_policy && status.enabled && (
        <Typography variant="caption" color="text.secondary">
          2FA is required by organization policy and cannot be disabled.
        </Typography>
      )}

      <AppCard padding={0}>
        <ListRow
          title="Change password"
          subtitle="Minimum 12 characters"
          leading={<LockOutlinedIcon color="action" fontSize="small" />}
          showChevron
          divider={false}
          onClick={() => {
            setSheetError(null);
            setPasswordOpen(true);
          }}
        />
      </AppCard>

      {/* Change Password Sheet */}
      <BottomSheet
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        title="Change password"
        footer={
          <>
            <Button variant="outlined" onClick={() => setPasswordOpen(false)} disabled={changing}>
              Cancel
            </Button>
            <Button type="submit" form="change-password-form" variant="contained" disabled={changing}>
              {changing ? 'Saving…' : 'Save'}
            </Button>
          </>
        }
      >
        <form id="change-password-form" onSubmit={handlePasswordChange} noValidate>
          <Stack spacing={2}>
            {sheetError && <Alert severity="error">{sheetError}</Alert>}
            <FormField
              label="Current password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
            <FormField
              label="New password (12+ chars)"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
            <FormField
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              required
            />
          </Stack>
        </form>
      </BottomSheet>

      {/* Regenerate Backup Codes Sheet */}
      <BottomSheet
        open={regenOpen}
        onClose={() => setRegenOpen(false)}
        title="Regenerate backup codes"
        subtitle="Existing backup codes will stop working"
        footer={
          <>
            <Button variant="outlined" onClick={() => setRegenOpen(false)} disabled={twoFaBusy}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="regen-codes-form"
              variant="contained"
              startIcon={<RefreshOutlinedIcon fontSize="small" />}
              disabled={twoFaBusy}
            >
              {twoFaBusy ? 'Generating…' : 'Generate'}
            </Button>
          </>
        }
      >
        <form id="regen-codes-form" onSubmit={handleRegenerate} noValidate>
          <Stack spacing={2}>
            {sheetError && <Alert severity="error">{sheetError}</Alert>}
            <FormField
              label="Password"
              type="password"
              autoComplete="current-password"
              value={twoFaPassword}
              onChange={(e) => setTwoFaPassword(e.target.value)}
              required
            />
            <FormField
              label="6-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={twoFaCode}
              onChange={(e) => setTwoFaCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
              required
              slotProps={{ htmlInput: { maxLength: 6 } }}
            />
          </Stack>
        </form>
      </BottomSheet>

      {/* Disable 2FA Sheet */}
      <BottomSheet
        open={disableOpen}
        onClose={() => setDisableOpen(false)}
        title="Disable 2FA"
        subtitle="Confirm with your password and code"
        footer={
          <>
            <Button variant="outlined" onClick={() => setDisableOpen(false)} disabled={twoFaBusy}>
              Cancel
            </Button>
            <Button type="submit" form="disable-2fa-form" variant="contained" color="error" disabled={twoFaBusy}>
              {twoFaBusy ? 'Disabling…' : 'Disable'}
            </Button>
          </>
        }
      >
        <form id="disable-2fa-form" onSubmit={handleDisable} noValidate>
          <Stack spacing={2}>
            {sheetError && <Alert severity="error">{sheetError}</Alert>}
            <FormField
              label="Password"
              type="password"
              autoComplete="current-password"
              value={twoFaPassword}
              onChange={(e) => setTwoFaPassword(e.target.value)}
              required
            />
            <FormField
              label="6-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={twoFaCode}
              onChange={(e) => setTwoFaCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
              required
              slotProps={{ htmlInput: { maxLength: 6 } }}
            />
          </Stack>
        </form>
      </BottomSheet>
    </Stack>
  );
}
