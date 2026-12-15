import { useEffect, useMemo, useRef, useState } from 'react';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { BrowserRouter, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from './app/store';
import { createAppTheme } from './theme/theme';
import AppRouter from './routes/AppRouter';
import NotificationStack from './components/common/NotificationStack';
import { ConfirmProvider } from './components/common/ConfirmDialog';
import { hydrateAuth, clearSession, logoutUser } from './features/auth/authSlice';
import { registerSessionExpiredCallback, setAccessToken } from './services/api';

const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const IDLE_CHECK_INTERVAL_MS = 30 * 1000;

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** Registers session-expired handling and the idle-session timeout (30 min). */
function SessionEffects() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const user = useSelector((state: RootState) => state.auth.user);
  const lastActivityRef = useRef<number>(Date.now());

  useEffect(() => {
    registerSessionExpiredCallback(() => {
      dispatch(clearSession());
      navigate('/login', { replace: true });
    });
    return () => registerSessionExpiredCallback(null);
  }, [dispatch, navigate]);

  useEffect(() => {
    if (!user) return undefined;
    lastActivityRef.current = Date.now();
    const touch = () => {
      lastActivityRef.current = Date.now();
    };
    const events: Array<keyof WindowEventMap> = ['mousedown', 'keydown', 'touchstart'];
    events.forEach((name) => window.addEventListener(name, touch, { passive: true }));
    const timer = window.setInterval(async () => {
      if (Date.now() - lastActivityRef.current > IDLE_TIMEOUT_MS) {
        await dispatch(logoutUser());
        setAccessToken(null);
        navigate('/login', { replace: true });
      }
    }, IDLE_CHECK_INTERVAL_MS);
    return () => {
      events.forEach((name) => window.removeEventListener(name, touch));
      window.clearInterval(timer);
    };
  }, [dispatch, navigate, user]);

  return null;
}

export default function App() {
  const dispatch = useDispatch<AppDispatch>();
  const themeMode = useSelector((state: RootState) => state.ui.themeMode);
  const [systemDark, setSystemDark] = useState(getSystemPrefersDark);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const resolvedMode = themeMode === 'dark' || (themeMode === 'system' && systemDark) ? 'dark' : 'light';
  const theme = useMemo(() => createAppTheme(resolvedMode), [resolvedMode]);

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedMode;
    document.documentElement.style.colorScheme = resolvedMode;
    document.documentElement.style.backgroundColor = theme.palette.background.default;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme.palette.primary.main);
  }, [resolvedMode, theme]);

  useEffect(() => {
    dispatch(hydrateAuth());
  }, [dispatch]);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <ConfirmProvider>
        <BrowserRouter>
          <SessionEffects />
          <AppRouter />
        </BrowserRouter>
        <NotificationStack />
      </ConfirmProvider>
    </ThemeProvider>
  );
}
