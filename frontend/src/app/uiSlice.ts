import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export type ThemePreference = 'light' | 'dark' | 'system';
export type SnackbarSeverity = 'success' | 'info' | 'warning' | 'error';

const THEME_STORAGE_KEY = 'webryxon_admin_theme';
const PRODUCT_STORAGE_KEY = 'webryxon_admin_product';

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
  return 'dark';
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
  /** Active product filter: 'all' or a product slug (top-bar switcher). */
  productSlug: string;
  snackbar: SnackbarState;
}

const initialState: UiState = {
  themeMode: getStoredTheme(),
  sidebarCollapsed: false,
  productSlug: getStoredProductSlug(),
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

export const { setThemeMode, toggleSidebarCollapsed, setProductSlug, showSnackbar, hideSnackbar } =
  uiSlice.actions;
export default uiSlice.reducer;
