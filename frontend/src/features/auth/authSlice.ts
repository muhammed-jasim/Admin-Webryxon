import axios from 'axios';
import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import api, { extractErrorMessage, hasStoredAccessToken, setAccessToken } from '../../services/api';

export type AdminRole = 'super_admin' | 'admin' | 'support';

export interface AdminUser {
  id: number;
  email: string;
  full_name: string;
  phone: string;
  role: AdminRole;
  is_active: boolean;
  totp_enabled: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface LoginResult {
  access?: string;
  user?: AdminUser;
  requires_2fa?: boolean;
  requires_setup?: boolean;
  pre_auth_token?: string;
}

export interface Setup2faResult {
  provisioning_uri: string;
  qr_png: string;
  secret_once: string;
}

export interface Confirm2faResult {
  access?: string;
  user?: AdminUser;
  backup_codes: string[];
  totp_enabled?: boolean;
}

const PRE_AUTH_STORAGE_KEY = 'webryxon_admin_pre_auth';
const USER_STORAGE_KEY = 'webryxon_admin_user';

function getStoredUser(): AdminUser | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AdminUser) : null;
  } catch {
    return null;
  }
}

function setStoredUser(user: AdminUser | null): void {
  try {
    if (!user) localStorage.removeItem(USER_STORAGE_KEY);
    else localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  } catch {
    // ignore storage errors
  }
}

function getStoredPreAuth(): { token: string; reason: string } | null {
  try {
    const raw = sessionStorage.getItem(PRE_AUTH_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as { token: string; reason: string }) : null;
  } catch {
    return null;
  }
}

function setStoredPreAuth(value: { token: string; reason: string } | null): void {
  try {
    if (!value?.token) sessionStorage.removeItem(PRE_AUTH_STORAGE_KEY);
    else sessionStorage.setItem(PRE_AUTH_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

interface AuthState {
  user: AdminUser | null;
  initialized: boolean;
  loading: boolean;
  error: string | null;
  preAuthToken: string | null;
  preAuthReason: 'totp_required' | 'setup_required' | null;
}

const storedPreAuth = getStoredPreAuth();
const storedUser = hasStoredAccessToken() ? getStoredUser() : null;
if (!hasStoredAccessToken()) setStoredUser(null);

const initialState: AuthState = {
  user: storedUser,
  initialized: Boolean(storedUser),
  loading: false,
  error: null,
  preAuthToken: storedPreAuth?.token ?? null,
  preAuthReason:
    storedPreAuth?.reason === 'setup_required' ? 'setup_required' : storedPreAuth ? 'totp_required' : null,
};

export const hydrateAuth = createAsyncThunk('auth/hydrate', async (_, { rejectWithValue }) => {
  try {
    const res = await api.get('/auth/me/');
    return res.data.user as AdminUser;
  } catch (error) {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    if (status === 401 || status === 403) {
      setAccessToken(null);
      setStoredUser(null);
      return rejectWithValue('unauthorized');
    }
    return rejectWithValue('network');
  }
});

export const loginUser = createAsyncThunk(
  'auth/login',
  async ({ email, password }: { email: string; password: string }, { rejectWithValue }) => {
    try {
      const res = await api.post<LoginResult>('/auth/login/', { email, password });
      if (res.data.access) {
        if (res.data.user) setAccessToken(res.data.access);
        return res.data;
      }
      return res.data; // requires_2fa / requires_setup branches
    } catch (error) {
      return rejectWithValue(extractErrorMessage(error, 'Invalid email or password.'));
    }
  }
);

export const verify2fa = createAsyncThunk(
  'auth/verify2fa',
  async (
    payload: { code?: string; backup_code?: string },
    { getState, rejectWithValue }
  ) => {
    try {
      const preAuthToken = (getState() as { auth: AuthState }).auth.preAuthToken;
      if (!preAuthToken) return rejectWithValue('Your verification session expired. Please log in again.');
      const res = await api.post<LoginResult>('/auth/login/verify-2fa/', {
        pre_auth_token: preAuthToken,
        ...(payload.code ? { code: payload.code } : {}),
        ...(payload.backup_code ? { backup_code: payload.backup_code } : {}),
      });
      if (res.data.access) setAccessToken(res.data.access);
      return res.data;
    } catch (error) {
      return rejectWithValue(extractErrorMessage(error, 'Invalid two-factor code.'));
    }
  }
);

export const setup2fa = createAsyncThunk('auth/setup2fa', async (_, { getState, rejectWithValue }) => {
  try {
    const state = getState() as { auth: AuthState };
    const headers = state.auth.preAuthToken
      ? { Authorization: `Bearer ${state.auth.preAuthToken}` }
      : undefined;
    const res = await api.post<Setup2faResult>('/auth/2fa/setup/', {}, { headers });
    return res.data;
  } catch (error) {
    return rejectWithValue(extractErrorMessage(error, 'Could not start 2FA setup.'));
  }
});

export const confirm2fa = createAsyncThunk(
  'auth/confirm2fa',
  async ({ code }: { code: string }, { getState, rejectWithValue }) => {
    try {
      const state = getState() as { auth: AuthState };
      const headers = state.auth.preAuthToken
        ? { Authorization: `Bearer ${state.auth.preAuthToken}` }
        : undefined;
      const res = await api.post<Confirm2faResult>('/auth/2fa/confirm/', { code }, { headers });
      if (res.data.access) setAccessToken(res.data.access);
      return res.data;
    } catch (error) {
      return rejectWithValue(extractErrorMessage(error, 'Invalid code.'));
    }
  }
);

export const fetchMe = createAsyncThunk('auth/fetchMe', async (_, { rejectWithValue }) => {
  try {
    const res = await api.get('/auth/me/');
    return res.data.user as AdminUser;
  } catch (error) {
    return rejectWithValue(extractErrorMessage(error, 'Could not load profile.'));
  }
});

export const logoutUser = createAsyncThunk('auth/logout', async () => {
  try {
    await api.post('/auth/logout/');
  } catch {
    // Clear local session regardless of network response.
  } finally {
    setAccessToken(null);
    setStoredUser(null);
    setStoredPreAuth(null);
  }
  return true;
});

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    clearSession(state) {
      state.user = null;
      state.preAuthToken = null;
      state.preAuthReason = null;
      state.error = null;
      setAccessToken(null);
      setStoredUser(null);
      setStoredPreAuth(null);
    },
    clearPreAuth(state) {
      state.preAuthToken = null;
      state.preAuthReason = null;
      setStoredPreAuth(null);
    },
    setUser(state, action: PayloadAction<AdminUser | null>) {
      state.user = action.payload;
      setStoredUser(action.payload);
      if (action.payload) state.initialized = true;
    },
    clearError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(hydrateAuth.pending, (state) => {
        if (!state.initialized) state.loading = true;
      })
      .addCase(hydrateAuth.fulfilled, (state, action) => {
        state.loading = false;
        state.initialized = true;
        state.user = action.payload;
        setStoredUser(action.payload);
        state.error = null;
      })
      .addCase(hydrateAuth.rejected, (state, action) => {
        state.loading = false;
        state.initialized = true;
        if (action.payload === 'unauthorized' || !hasStoredAccessToken()) {
          state.user = null;
          setStoredUser(null);
        }
      })
      .addCase(loginUser.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.loading = false;
        state.error = null;
        const payload = action.payload;
        if (payload.requires_2fa && payload.pre_auth_token) {
          state.preAuthToken = payload.pre_auth_token;
          state.preAuthReason = 'totp_required';
          setStoredPreAuth({ token: payload.pre_auth_token, reason: 'totp_required' });
        } else if (payload.requires_setup && payload.pre_auth_token) {
          state.preAuthToken = payload.pre_auth_token;
          state.preAuthReason = 'setup_required';
          setStoredPreAuth({ token: payload.pre_auth_token, reason: 'setup_required' });
        } else if (payload.user) {
          state.user = payload.user;
          setStoredUser(payload.user);
          state.initialized = true;
          state.preAuthToken = null;
          state.preAuthReason = null;
          setStoredPreAuth(null);
        }
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.loading = false;
        state.error = typeof action.payload === 'string' ? action.payload : 'Login failed.';
      })
      .addCase(verify2fa.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(verify2fa.fulfilled, (state, action) => {
        state.loading = false;
        state.error = null;
        if (action.payload.user) {
          state.user = action.payload.user;
          setStoredUser(action.payload.user);
          state.initialized = true;
        }
        state.preAuthToken = null;
        state.preAuthReason = null;
        setStoredPreAuth(null);
      })
      .addCase(verify2fa.rejected, (state, action) => {
        state.loading = false;
        state.error = typeof action.payload === 'string' ? action.payload : 'Verification failed.';
      })
      .addCase(confirm2fa.fulfilled, (state, action) => {
        state.error = null;
        if (action.payload.user) {
          state.user = action.payload.user;
          setStoredUser(action.payload.user);
          state.initialized = true;
        } else if (action.payload.totp_enabled && state.user) {
          state.user = { ...state.user, totp_enabled: true };
          setStoredUser(state.user);
        }
        if (action.payload.access) {
          state.preAuthToken = null;
          state.preAuthReason = null;
          setStoredPreAuth(null);
        }
      })
      .addCase(fetchMe.fulfilled, (state, action) => {
        state.user = action.payload;
        setStoredUser(action.payload);
      })
      .addCase(logoutUser.fulfilled, (state) => {
        state.user = null;
        state.preAuthToken = null;
        state.preAuthReason = null;
        state.error = null;
        state.loading = false;
      });
  },
});

export const { clearSession, clearPreAuth, setUser, clearError } = authSlice.actions;
export default authSlice.reducer;

export function hasRole(user: AdminUser | null, roles: AdminRole[]): boolean {
  return Boolean(user && roles.includes(user.role));
}

export function isSuperAdmin(user: AdminUser | null): boolean {
  return Boolean(user && user.role === 'super_admin');
}
