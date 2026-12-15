import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, Chip, Stack, TextField, Typography } from '@mui/material';
import { useNavigate, useParams } from 'react-router-dom';
import api, { extractErrorMessage } from '../../services/api';
import AuthLayout from './AuthLayout';
import { LoadingView } from '../../components/common/StateViews';

interface InviteVerify {
  email: string;
  role: string;
}

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  support: 'Support (read-only)',
};

export default function AcceptInvitePage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [invite, setInvite] = useState<InviteVerify | null>(null);
  const [invalidReason, setInvalidReason] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get('/auth/invite/verify/', { params: { token } });
        if (!cancelled) setInvite(res.data as InviteVerify);
      } catch (err) {
        if (!cancelled) setInvalidReason(extractErrorMessage(err, 'This invitation is invalid or expired.'));
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!fullName.trim()) return setError('Full name is required.');
    if (password.length < 12) return setError('Password must be at least 12 characters.');
    if (password !== confirmPassword) return setError('Passwords do not match.');
    setLoading(true);
    try {
      await api.post('/auth/invite/accept/', {
        token,
        full_name: fullName.trim(),
        password,
      });
      navigate('/login', { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not accept this invitation.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Accept your invitation"
      subtitle="Set your name and password to activate your Webryxon Admin account."
    >
      {checking ? (
        <LoadingView rows={2} delayMs={0} />
      ) : invalidReason || !invite ? (
        <Stack spacing={2}>
          <Alert severity="error">{invalidReason || 'This invitation is invalid or expired.'}</Alert>
          <Typography variant="body2" color="text.secondary">
            Ask a Super Admin to send you a new invitation link.
          </Typography>
          <Button variant="contained" fullWidth onClick={() => navigate('/login')}>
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
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Typography variant="body2" color="text.secondary">
                Invited as
              </Typography>
              <Chip label={ROLE_LABELS[invite.role] ?? invite.role} color="primary" variant="outlined" />
              <Typography variant="body2" sx={{ wordBreak: 'break-all' }}>
                {invite.email}
              </Typography>
            </Stack>
            <TextField label="Email" value={invite.email} disabled fullWidth />
            <TextField
              label="Full name"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              autoFocus
            />
            <TextField
              label="Password (12+ characters)"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <TextField
              label="Confirm password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
            <Button type="submit" variant="contained" size="large" disabled={loading} fullWidth>
              {loading ? 'Activating…' : 'Activate account'}
            </Button>
          </Stack>
        </form>
      )}
    </AuthLayout>
  );
}
