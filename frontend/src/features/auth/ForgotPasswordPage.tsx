import { useState, type FormEvent } from 'react';
import { Alert, Button, Link, Stack, TextField, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { extractErrorMessage } from '../../services/api';
import api from '../../services/api';
import AuthLayout from './AuthLayout';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    setLoading(true);
    try {
      await api.post('/auth/password/forgot/', { email: email.trim() });
      setSent(true);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not send the reset email.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Reset your password" subtitle="We'll email you a reset link if that account exists.">
      {sent ? (
        <Stack spacing={2}>
          <Alert severity="success">
            If that email is registered, a password reset link has been sent. Check your inbox (and spam folder).
          </Alert>
          <Typography variant="body2" textAlign="center">
            <Link component={RouterLink} to="/login" underline="hover">
              Back to sign in
            </Link>
          </Typography>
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
              label="Email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
            />
            <Button type="submit" variant="contained" size="large" disabled={loading} fullWidth>
              {loading ? 'Sending…' : 'Send reset link'}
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
