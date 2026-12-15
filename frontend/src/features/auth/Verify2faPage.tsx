import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, Link, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { clearPreAuth, verify2fa } from './authSlice';
import AuthLayout from './AuthLayout';

export default function Verify2faPage() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const { loading, error, preAuthToken, user } = useSelector((state: RootState) => state.auth);
  const [mode, setMode] = useState<'code' | 'backup'>('code');
  const [code, setCode] = useState('');
  const [backupCode, setBackupCode] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);

  useEffect(() => {
    if (!preAuthToken && !user) navigate('/login', { replace: true });
    if (user) navigate('/dashboard', { replace: true });
  }, [preAuthToken, user, navigate]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFieldError(null);
    if (mode === 'code' && !/^\d{6}$/.test(code.trim())) {
      return setFieldError('Enter the 6-digit code from your authenticator app.');
    }
    if (mode === 'backup' && !backupCode.trim()) {
      return setFieldError('Enter a backup recovery code.');
    }
    const result = await dispatch(
      verify2fa(mode === 'code' ? { code: code.trim() } : { backup_code: backupCode.trim() })
    );
    if (verify2fa.fulfilled.match(result)) {
      navigate('/dashboard', { replace: true });
    }
  };

  const handleBack = () => {
    dispatch(clearPreAuth());
    navigate('/login');
  };

  return (
    <AuthLayout title="Two-factor verification" subtitle="Enter the 6-digit code from Google Authenticator (or a backup code).">
      <form onSubmit={handleSubmit} noValidate>
        <Stack spacing={2}>
          {(error || fieldError) && (
            <Alert severity="error" onClose={() => setFieldError(null)}>
              {fieldError || error}
            </Alert>
          )}
          <ToggleButtonGroup
            exclusive
            value={mode}
            onChange={(_, value: 'code' | 'backup' | null) => {
              if (value) setMode(value);
            }}
            fullWidth
            size="small"
          >
            <ToggleButton value="code" sx={{ flex: 1 }}>
              Authenticator code
            </ToggleButton>
            <ToggleButton value="backup" sx={{ flex: 1 }}>
              Backup code
            </ToggleButton>
          </ToggleButtonGroup>
          {mode === 'code' ? (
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
          ) : (
            <TextField
              label="Backup recovery code"
              autoComplete="off"
              value={backupCode}
              onChange={(e) => setBackupCode(e.target.value)}
              required
              autoFocus
            />
          )}
          <Button type="submit" variant="contained" size="large" disabled={loading} fullWidth>
            {loading ? 'Verifying…' : 'Verify and sign in'}
          </Button>
          <Typography variant="body2" textAlign="center">
            <Link component="button" type="button" onClick={handleBack} underline="hover">
              Back to sign in
            </Link>
          </Typography>
        </Stack>
      </form>
    </AuthLayout>
  );
}
