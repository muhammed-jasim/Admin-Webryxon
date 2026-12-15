import { useState, type FormEvent } from 'react';
import { Alert, Button, Link, Stack, TextField, Typography } from '@mui/material';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { extractErrorMessage } from '../../services/api';
import api from '../../services/api';
import AuthLayout from './AuthLayout';

export default function ResetPasswordPage() {
  const { uid, token } = useParams<{ uid: string; token: string }>();
  const navigate = useNavigate();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (newPassword.length < 12) {
      setError('Password must be at least 12 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await api.post('/auth/password/reset/', { uid, token, new_password: newPassword });
      setDone(true);
    } catch (err) {
      setError(extractErrorMessage(err, 'This reset link is invalid or expired.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Set a new password" subtitle="Use at least 12 characters — a mix of letters, numbers and symbols is strongest.">
      {done ? (
        <Stack spacing={2}>
          <Alert severity="success">Password updated. You can now sign in with your new password.</Alert>
          <Button variant="contained" size="large" fullWidth onClick={() => navigate('/login')}>
            Go to sign in
          </Button>
        </Stack>
      ) : (
        <form onSubmit={handleSubmit} noValidate>
          <Stack spacing={2}>
            {error && (
              <Alert severity="error" onClose={() => setError(null)}>
                {error}
              </Alert>
            )}
            <TextField
              label="New password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              autoFocus
            />
            <TextField
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
            <Button type="submit" variant="contained" size="large" disabled={loading} fullWidth>
              {loading ? 'Updating…' : 'Update password'}
            </Button>
            <Typography variant="body2" textAlign="center">
              <Link component={RouterLink} to="/login" underline="hover">
                Back to sign in
              </Link>
            </Typography>
          </Stack>
        </form>
      )}
    </AuthLayout>
  );
}
