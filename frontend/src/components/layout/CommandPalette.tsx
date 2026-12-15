import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Chip,
  Dialog,
  DialogContent,
  InputAdornment,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import SecurityOutlinedIcon from '@mui/icons-material/SecurityOutlined';
import SyncOutlinedIcon from '@mui/icons-material/SyncOutlined';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { getAccessibleNavItems } from '../../config/navigation';
import { logoutUser } from '../../features/auth/authSlice';
import { setThemeMode } from '../../app/uiSlice';
import { EmptyStateView } from '../common/StateViews';

interface PaletteAction {
  id: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  keywords: string;
  run: () => void;
}

/** ⌘K / Ctrl+K command palette: jump to sections and run quick actions. */
export default function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const user = useSelector((state: RootState) => state.auth.user);
  const themeMode = useSelector((state: RootState) => state.ui.themeMode);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      const t = setTimeout(() => inputRef.current?.focus(), 60);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [open]);

  const actions = useMemo<PaletteAction[]>(() => {
    const go = (path: string) => () => {
      onClose();
      navigate(path);
    };
    const navActions: PaletteAction[] = getAccessibleNavItems(user).map((item) => {
      const Icon = item.icon;
      return {
        id: `nav-${item.key}`,
        label: `Go to ${item.label}`,
        hint: item.path,
        icon: <Icon fontSize="small" />,
        keywords: `${item.label} ${item.path} ${item.section}`,
        run: go(item.path),
      };
    });
    const extra: PaletteAction[] = [
      {
        id: 'action-theme',
        label: themeMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
        hint: 'Appearance',
        icon: themeMode === 'dark' ? <LightModeOutlinedIcon fontSize="small" /> : <DarkModeOutlinedIcon fontSize="small" />,
        keywords: 'theme dark light mode appearance',
        run: () => {
          dispatch(setThemeMode(themeMode === 'dark' ? 'light' : 'dark'));
          onClose();
        },
      },
      {
        id: 'action-sync',
        label: 'Sync products',
        hint: '/products',
        icon: <SyncOutlinedIcon fontSize="small" />,
        keywords: 'sync erp update refresh products',
        run: go('/products'),
      },
      {
        id: 'action-security-setup',
        label: 'Security & 2FA settings',
        hint: '/security',
        icon: <SecurityOutlinedIcon fontSize="small" />,
        keywords: '2fa password security authenticator',
        run: go('/security'),
      },
      {
        id: 'action-logout',
        label: 'Log out',
        hint: 'Session',
        icon: <LogoutOutlinedIcon fontSize="small" color="error" />,
        keywords: 'logout sign out session',
        run: () => {
          onClose();
          void dispatch(logoutUser()).then(() => navigate('/login', { replace: true }));
        },
      },
    ];
    return [...navActions, ...extra];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, themeMode, dispatch, navigate, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((a) => `${a.label} ${a.hint ?? ''} ${a.keywords}`.toLowerCase().includes(q));
  }, [actions, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelectedIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelectedIndex((i) => Math.max(i - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      filtered[selectedIndex]?.run();
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogContent sx={{ p: 2 }}>
        <Stack spacing={1.5}>
          <TextField
            inputRef={inputRef}
            placeholder="Search pages and actions…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchOutlinedIcon fontSize="small" color="action" />
                  </InputAdornment>
                ),
                endAdornment: (
                  <InputAdornment position="end">
                    <Chip label="ESC" size="small" variant="outlined" sx={{ height: 22, fontSize: '0.6875rem' }} />
                  </InputAdornment>
                ),
              },
            }}
          />
          {filtered.length === 0 ? (
            <EmptyStateView title="No matches" description="Try a different search — pages, sync, theme and security are available." />
          ) : (
            <List disablePadding sx={{ maxHeight: 360, overflowY: 'auto' }}>
              {filtered.map((action, idx) => (
                <ListItemButton
                  key={action.id}
                  selected={idx === selectedIndex}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => action.run()}
                  sx={{ borderRadius: 2 }}
                >
                  <ListItemIcon sx={{ minWidth: 38, color: idx === selectedIndex ? 'primary.main' : 'text.secondary' }}>
                    {action.icon}
                  </ListItemIcon>
                  <ListItemText primary={action.label} primaryTypographyProps={{ variant: 'body2', fontWeight: idx === selectedIndex ? 600 : 400 }} />
                  {action.hint && (
                    <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
                      {action.hint}
                    </Typography>
                  )}
                </ListItemButton>
              ))}
            </List>
          )}
          <Typography variant="caption" color="text.secondary">
            ↑↓ to navigate · ↵ to run · ESC to close
          </Typography>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
