import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PasswordOutlinedIcon from '@mui/icons-material/PasswordOutlined';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { fetchMe } from './authSlice';
import { showSnackbar } from '../../app/uiSlice';
import api, { extractErrorMessage, setAccessToken } from '../../services/api';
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
  const theme = useTheme();
  const fullScreenDialog = useMediaQuery(theme.breakpoints.down('sm'));
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const user = useSelector((state: RootState) => state.auth.user);
  const [status, setStatus] = useState<TwoFaStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Password change form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changing, setChanging] = useState(false);

  // 2FA dialogs
  const [regenOpen, setRegenOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [twoFaPassword, setTwoFaPassword] = useState('');
  const [twoFaCode, setTwoFaCode] = useState('');
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const [newBackupCodes, setNewBackupCodes] = useState<string[] | null>(null);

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
    setError(null);
    if (newPassword.length < 12) {
      setError('New password must be at least 12 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('New passwords do not match.');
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
      dispatch(showSnackbar({ message: 'Password changed successfully.', severity: 'success' }));
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not change your password.'));
    } finally {
      setChanging(false);
    }
  };

  const handleRegenerate = async (event: FormEvent) => {
    event.preventDefault();
    setTwoFaBusy(true);
    setError(null);
    try {
      const res = await api.post('/auth/2fa/backup-codes/regenerate/', {
        password: twoFaPassword,
        code: twoFaCode.trim(),
      });
      setNewBackupCodes(res.data.backup_codes as string[]);
      setRegenOpen(false);
      setTwoFaPassword('');
      setTwoFaCode('');
      dispatch(showSnackbar({ message: 'New backup codes generated. Old codes no longer work.', severity: 'success' }));
      await loadStatus();
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not regenerate backup codes.'));
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleDisable = async (event: FormEvent) => {
    event.preventDefault();
    setTwoFaBusy(true);
    setError(null);
    try {
      await api.post('/auth/2fa/disable/', { password: twoFaPassword, code: twoFaCode.trim() });
      setDisableOpen(false);
      setTwoFaPassword('');
      setTwoFaCode('');
      dispatch(showSnackbar({ message: 'Two-factor authentication disabled.', severity: 'success' }));
      await dispatch(fetchMe());
      await loadStatus();
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not disable two-factor authentication.'));
    } finally {
      setTwoFaBusy(false);
    }
  };

  const openDisableConfirm = async () => {
    const ok = await confirm({
      title: 'Disable two-factor authentication?',
      message: 'Your account will be protected by password only. You can re-enable 2FA at any time.',
      confirmLabel: 'Disable 2FA',
      destructive: true,
    });
    if (ok) setDisableOpen(true);
  };

  if (loading && !status) {
    return (
      <Stack spacing={2}>
        <Typography variant="h5">Security</Typography>
        <LoadingView rows={2} />
      </Stack>
    );
  }

  return (
    <Stack spacing={2.5} sx={{ maxWidth: 760 }}>
      <Stack spacing={0.5}>
        <Typography variant="h5">Security</Typography>
        <Typography variant="body2" color="text.secondary">
          Password and two-factor authentication for {user?.email}
        </Typography>
      </Stack>

      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {newBackupCodes && (
        <Card>
          <CardContent>
            <Stack spacing={1.5}>
              <Typography variant="subtitle1">Your new backup codes</Typography>
              <BackupCodesList codes={newBackupCodes} />
              <Button variant="outlined" onClick={() => setNewBackupCodes(null)}>
                Done — I&apos;ve saved them
              </Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent>
          <Stack spacing={1.5}>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <VerifiedUserOutlinedIcon color="primary" fontSize="small" />
              <Typography variant="subtitle1">Two-factor authentication (TOTP)</Typography>
              {status && (
                <Chip
                  label={status.enabled ? 'Enabled' : 'Not enabled'}
                  color={status.enabled ? 'success' : 'warning'}
                  variant="outlined"
                />
              )}
              {status?.required_by_policy && <Chip label="Required by policy" color="primary" variant="outlined" />}
            </Stack>
            {status && (
              <Stack spacing={0.5}>
                <Typography variant="body2" color="text.secondary">
                  {status.enabled
                    ? `Enabled${status.confirmed_at ? ` on ${new Date(status.confirmed_at).toLocaleDateString()}` : ''}. Sign-in requires a 6-digit authenticator code or a backup code.`
                    : 'Protect your account with an authenticator app (Google Authenticator or similar).'}
                </Typography>
                {status.enabled && (
                  <Typography variant="body2" color="text.secondary">
                    Backup codes remaining: {status.backup_codes_remaining} (each works once)
                  </Typography>
                )}
              </Stack>
            )}
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {!status?.enabled && (
                <Button variant="contained" onClick={() => navigate('/security/setup')}>
                  Set up 2FA
                </Button>
              )}
              {status?.enabled && (
                <>
                  <Button
                    variant="outlined"
                    startIcon={<RefreshOutlinedIcon fontSize="small" />}
                    onClick={() => setRegenOpen(true)}
                  >
                    Regenerate backup codes
                  </Button>
                  {!status.required_by_policy && (
                    <Button variant="outlined" color="error" onClick={() => void openDisableConfirm()}>
                      Disable 2FA
                    </Button>
                  )}
                </>
              )}
            </Stack>
            {status?.required_by_policy && status.enabled && (
              <Typography variant="caption" color="text.secondary">
                2FA is mandatory for all admins — disabling is blocked by policy. A Super Admin can reset it
                if you are locked out.
              </Typography>
            )}
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <form onSubmit={handlePasswordChange} noValidate>
            <Stack spacing={1.5}>
              <Stack direction="row" spacing={1} alignItems="center">
                <PasswordOutlinedIcon color="primary" fontSize="small" />
                <Typography variant="subtitle1">Change password</Typography>
              </Stack>
              <TextField
                label="Current password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
              <TextField
                label="New password (12+ characters)"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <TextField
                label="Confirm new password"
                type="password"
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                required
              />
              <Box>
                <Button type="submit" variant="contained" disabled={changing} startIcon={<LockOutlinedIcon fontSize="small" />}>
                  {changing ? 'Changing…' : 'Change password'}
                </Button>
              </Box>
            </Stack>
          </form>
        </CardContent>
      </Card>

      <Dialog open={regenOpen} onClose={() => setRegenOpen(false)} maxWidth="xs" fullWidth fullScreen={fullScreenDialog}>
        <form onSubmit={handleRegenerate} noValidate>
          <DialogTitle>Regenerate backup codes</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <Typography variant="body2" color="text.secondary">
                All existing backup codes will stop working. Confirm with your password and current 2FA code.
              </Typography>
              <TextField
                label="Password"
                type="password"
                autoComplete="current-password"
                value={twoFaPassword}
                onChange={(e) => setTwoFaPassword(e.target.value)}
                required
                autoFocus
              />
              <TextField
                label="6-digit code"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={twoFaCode}
                onChange={(e) => setTwoFaCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                required
                slotProps={{ htmlInput: { maxLength: 6 } }}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setRegenOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={twoFaBusy}>
              {twoFaBusy ? 'Generating…' : 'Generate new codes'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog open={disableOpen} onClose={() => setDisableOpen(false)} maxWidth="xs" fullWidth fullScreen={fullScreenDialog}>
        <form onSubmit={handleDisable} noValidate>
          <DialogTitle>Disable two-factor authentication</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <Typography variant="body2" color="text.secondary">
                Confirm with your password and current 2FA code.
              </Typography>
              <TextField
                label="Password"
                type="password"
                autoComplete="current-password"
                value={twoFaPassword}
                onChange={(e) => setTwoFaPassword(e.target.value)}
                required
                autoFocus
              />
              <TextField
                label="6-digit code"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={twoFaCode}
                onChange={(e) => setTwoFaCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                required
                slotProps={{ htmlInput: { maxLength: 6 } }}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setDisableOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained" color="error" disabled={twoFaBusy}>
              {twoFaBusy ? 'Disabling…' : 'Disable 2FA'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </Stack>
  );
}
