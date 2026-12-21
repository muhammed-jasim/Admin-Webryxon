import { useEffect, useState, type FormEvent } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  InputAdornment,
  Link,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import MailOutlineRoundedIcon from '@mui/icons-material/MailOutlineRounded';
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { clearError, loginUser } from './authSlice';
import AuthLayout from './AuthLayout';
import { wakeBackend } from '../../services/api';

export default function LoginPage() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const { loading, error, user } = useSelector((state: RootState) => state.auth);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    wakeBackend();
  }, []);

  useEffect(() => {
    if (user) navigate('/dashboard', { replace: true });
  }, [user, navigate]);

  const dismissServerError = () => {
    if (error) dispatch(clearError());
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setEmailError(null);
    setPasswordError(null);
    dismissServerError();

    const trimmedEmail = email.trim();
    let hasError = false;
    if (!trimmedEmail) {
      setEmailError('Email is required.');
      hasError = true;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setEmailError('Enter a valid email address.');
      hasError = true;
    }
    if (!password) {
      setPasswordError('Password is required.');
      hasError = true;
    }
    if (hasError) return;

    const result = await dispatch(loginUser({ email: trimmedEmail, password }));
    if (loginUser.fulfilled.match(result)) {
      if (result.payload.requires_2fa) navigate('/login/verify-2fa');
      else if (result.payload.requires_setup) navigate('/login/setup-2fa');
      else if (result.payload.access) navigate('/dashboard', { replace: true });
    }
  };

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in with your Webryxon administrator credentials.">
      <form onSubmit={handleSubmit} noValidate>
        <Stack spacing={2.25}>
          {error && (
            <Alert severity="error" onClose={dismissServerError} sx={{ borderRadius: '12px' }}>
              {error}
            </Alert>
          )}

          <TextField
            label="Work email"
            placeholder="you@webryxon.com"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (emailError) setEmailError(null);
              dismissServerError();
            }}
            error={Boolean(emailError)}
            helperText={emailError ?? undefined}
            required
            autoFocus
            sx={{ '& .MuiOutlinedInput-input': { pl: 0 } }}
            slotProps={{
              inputLabel: { shrink: true },
              htmlInput: { enterKeyHint: 'next' },
              input: {
                startAdornment: (
                  <InputAdornment position="start" sx={{ color: 'text.secondary' }}>
                    <MailOutlineRoundedIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
            }}
          />

          <Stack spacing={0.75}>
            <TextField
              label="Password"
              placeholder="Enter your password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (passwordError) setPasswordError(null);
                dismissServerError();
              }}
              error={Boolean(passwordError)}
              helperText={passwordError ?? undefined}
              required
              sx={{ '& .MuiOutlinedInput-input': { pl: 0 } }}
              slotProps={{
                inputLabel: { shrink: true },
                htmlInput: { enterKeyHint: 'go' },
                input: {
                  startAdornment: (
                    <InputAdornment position="start" sx={{ color: 'text.secondary' }}>
                      <LockOutlinedIcon fontSize="small" />
                    </InputAdornment>
                  ),
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((v) => !v)}
                        edge="end"
                      >
                        {showPassword ? (
                          <VisibilityOffOutlinedIcon fontSize="small" />
                        ) : (
                          <VisibilityOutlinedIcon fontSize="small" />
                        )}
                      </IconButton>
                    </InputAdornment>
                  ),
                },
              }}
            />

            <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Link
                component={RouterLink}
                to="/forgot-password"
                variant="body2"
                underline="hover"
                sx={{ fontWeight: 500, py: 0.5 }}
              >
                Forgot password?
              </Link>
            </Box>
          </Stack>

          <Button
            type="submit"
            variant="contained"
            size="large"
            disabled={loading}
            fullWidth
            startIcon={loading ? <CircularProgress size={18} color="inherit" /> : undefined}
            sx={{ mt: 0.5 }}
          >
            {loading ? 'Signing in…' : 'Sign in'}
          </Button>

          <Stack
            direction="row"
            spacing={1}
            alignItems="center"
            justifyContent="center"
            sx={{ pt: 0.5, color: 'text.secondary' }}
          >
            <ShieldOutlinedIcon sx={{ fontSize: 16 }} />
            <Typography variant="caption" color="text.secondary">
              Protected by two-factor authentication
            </Typography>
          </Stack>
        </Stack>
      </form>
    </AuthLayout>
  );
}
