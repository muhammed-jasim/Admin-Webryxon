import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Alert, Box, Button, Divider, Link, Stack, TextField, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { clearPreAuth, confirm2fa, setup2fa, type Setup2faResult } from './authSlice';
import AuthLayout from './AuthLayout';
import BackupCodesList from './BackupCodesList';

/**
 * 2FA enrollment (QR setup). Used in two flows:
 *  - forced: /login/setup-2fa with a pre-auth token (policy requires 2FA)
 *  - voluntary: /security/setup while already signed in (full token)
 */
export default function Setup2faPage({ voluntary = false }: { voluntary?: boolean }) {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const { loading, error, preAuthToken, user } = useSelector((state: RootState) => state.auth);
  const [setup, setSetup] = useState<Setup2faResult | null>(null);
  const [code, setCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const startSetup = useCallback(async () => {
    const result = await dispatch(setup2fa());
    if (setup2fa.fulfilled.match(result)) setSetup(result.payload);
  }, [dispatch]);

  useEffect(() => {
    if (!voluntary && !preAuthToken && !user) {
      navigate('/login', { replace: true });
      return;
    }
    if (voluntary && !user) {
      navigate('/login', { replace: true });
      return;
    }
    void startSetup();
  }, [voluntary, preAuthToken, user, navigate, startSetup]);

  const handleConfirm = async (event: FormEvent) => {
    event.preventDefault();
    setFieldError(null);
    if (!/^\d{6}$/.test(code.trim())) {
      return setFieldError('Enter the 6-digit code shown in your authenticator app.');
    }
    const result = await dispatch(confirm2fa({ code: code.trim() }));
    if (confirm2fa.fulfilled.match(result)) {
      setBackupCodes(result.payload.backup_codes);
    }
  };

  const handleContinue = () => {
    if (voluntary) {
      navigate('/security');
    } else {
      dispatch(clearPreAuth());
      navigate('/dashboard', { replace: true });
    }
  };

  return (
    <AuthLayout
      title={backupCodes ? '2FA enabled' : 'Set up two-factor authentication'}
      subtitle={
        backupCodes
          ? 'Save your backup codes, then continue.'
          : 'Scan the QR code with Google Authenticator (or similar), then enter the 6-digit code.'
      }
    >
      {(error || fieldError) && (
        <Alert severity="error" onClose={() => setFieldError(null)}>
          {fieldError || error}
        </Alert>
      )}

      {backupCodes ? (
        <Stack spacing={2}>
          <BackupCodesList codes={backupCodes} />
          <Button type="button" variant="contained" size="large" fullWidth onClick={handleContinue}>
            I&apos;ve saved my codes — continue
          </Button>
        </Stack>
      ) : setup ? (
        <form onSubmit={handleConfirm} noValidate>
          <Stack spacing={2}>
            <Box sx={{ display: 'flex', justifyContent: 'center' }}>
              <Box
                component="img"
                src={setup.qr_png}
                alt="QR code for two-factor authentication setup"
                sx={{ width: 180, height: 180, bgcolor: '#ffffff', p: 1, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}
              />
            </Box>
            <Stack spacing={0.5} alignItems="center">
              <Typography variant="caption" color="text.secondary" textAlign="center">
                Can&apos;t scan? Enter this secret key manually:
              </Typography>
              <Typography
                variant="body2"
                sx={{ fontFamily: 'monospace', wordBreak: 'break-all', textAlign: 'center', userSelect: 'all' }}
              >
                {setup.secret_once}
              </Typography>
            </Stack>
            <Divider />
            <TextField
              label="6-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
              required
              autoFocus
              slotProps={{ htmlInput: { maxLength: 6, style: { textAlign: 'center', letterSpacing: '0.4em', fontSize: '1.25rem' } } }}
            />
            <Button type="submit" variant="contained" size="large" disabled={loading} fullWidth>
              {loading ? 'Confirming…' : 'Confirm and enable 2FA'}
            </Button>
            <Typography variant="body2" textAlign="center" color="text.secondary">
              Problems scanning?{' '}
              <Link component="button" type="button" onClick={() => void startSetup()} underline="hover">
                Generate a new QR code
              </Link>
            </Typography>
          </Stack>
        </form>
      ) : (
        <Alert severity="info">Preparing your QR code…</Alert>
      )}
    </AuthLayout>
  );
}
