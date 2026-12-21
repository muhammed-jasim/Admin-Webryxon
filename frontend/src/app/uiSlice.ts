import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export type ThemePreference = 'light' | 'dark' | 'system';
export type SnackbarSeverity = 'success' | 'info' | 'warning' | 'error';

const THEME_STORAGE_KEY = 'webryxon_admin_theme';
const PRODUCT_STORAGE_KEY = 'webryxon_admin_product';
const PRODUCT_ENV_MAP_KEY = 'webryxon_admin_product_envs';

export function getStoredProductSlug(): string {
  try {
    return localStorage.getItem(PRODUCT_STORAGE_KEY) || 'all';
  } catch {
    return 'all';
  }
}

function getStoredTheme(): ThemePreference {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // ignore storage errors
  }
  return 'system';
}

function getStoredProductEnvs(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PRODUCT_ENV_MAP_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed as Record<string, string>;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

interface SnackbarState {
  open: boolean;
  message: string;
  severity: SnackbarSeverity;
  snackKey: number;
}

interface UiState {
  themeMode: ThemePreference;
  sidebarCollapsed: boolean;
  /** Active product filter: 'all' or a server slug. */
  productSlug: string;
  /** Persisted selected environment per product group key ('all' | 'production' | 'test' | ...). */
  selectedEnvByProduct: Record<string, string>;
  snackbar: SnackbarState;
}

const initialState: UiState = {
  themeMode: getStoredTheme(),
  sidebarCollapsed: false,
  productSlug: getStoredProductSlug(),
  selectedEnvByProduct: getStoredProductEnvs(),
  snackbar: { open: false, message: '', severity: 'info', snackKey: 0 },
};

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    setThemeMode(state, action: PayloadAction<ThemePreference>) {
      state.themeMode = action.payload;
      try {
        localStorage.setItem(THEME_STORAGE_KEY, action.payload);
      } catch {
        // ignore storage errors
      }
    },
    toggleSidebarCollapsed(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed;
    },
    setProductSlug(state, action: PayloadAction<string>) {
      state.productSlug = action.payload;
      try {
        localStorage.setItem(PRODUCT_STORAGE_KEY, action.payload);
      } catch {
        // ignore storage errors
      }
    },
    setProductEnv(state, action: PayloadAction<{ productKey: string; env: string }>) {
      state.selectedEnvByProduct[action.payload.productKey] = action.payload.env;
      try {
        localStorage.setItem(PRODUCT_ENV_MAP_KEY, JSON.stringify(state.selectedEnvByProduct));
      } catch {
        // ignore storage errors
      }
    },
    showSnackbar(
      state,
      action: PayloadAction<{ message: string; severity?: SnackbarSeverity }>
    ) {
      state.snackbar = {
        open: true,
        message: action.payload.message,
        severity: action.payload.severity ?? 'info',
        snackKey: Date.now(),
      };
    },
    hideSnackbar(state) {
      state.snackbar.open = false;
    },
  },
});

export const {
  setThemeMode,
  toggleSidebarCollapsed,
  setProductSlug,
  setProductEnv,
  showSnackbar,
  hideSnackbar,
} = uiSlice.actions;
export default uiSlice.reducer;
