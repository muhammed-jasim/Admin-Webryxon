import { alpha, createTheme } from '@mui/material/styles';

/**
 * Webryxon Admin theme — calm, minimal, mobile-first design system.
 * - Strict type scale: 12, 14, 16, 20, 24px (never below 12px).
 * - 4/8px spacing grid (spacing: 8).
 * - One brand accent (#1F665A); green/amber/red reserved strictly for status.
 * - Rounded corners 12–16px, subtle 1px borders, minimal elevation.
 */
export type ThemeMode = 'light' | 'dark';

export const BRAND_ACCENT = '#1F665A';
export const BRAND_GRADIENT = '#1F665A';
export const BRAND_GRADIENT_SOFT = 'rgba(31, 102, 90, 0.12)';

export function createAppTheme(mode: ThemeMode) {
  const isDark = mode === 'dark';

  const bgDefault = isDark ? '#0B0E0D' : '#F6F8F7';
  const bgPaper = isDark ? '#141917' : '#FFFFFF';
  const bgSubtle = isDark ? '#1B221F' : '#EEF2F0';
  const borderColor = isDark ? '#252E2A' : '#E2E8E5';
  const inputBorder = isDark ? '#323D38' : '#CBD5D0';
  const textPrimary = isDark ? '#F2F5F4' : '#111917';
  const textSecondary = isDark ? '#98A6A1' : '#5C6B66';
  const accentText = isDark ? '#45B59F' : '#1F665A';

  return createTheme({
    spacing: 8,
    palette: {
      mode,
      primary: {
        main: BRAND_ACCENT,
        light: accentText,
        dark: '#184F46',
        contrastText: '#FFFFFF',
      },
      secondary: {
        main: accentText,
        contrastText: '#FFFFFF',
      },
      success: { main: isDark ? '#4ADE80' : '#15803D' },
      warning: { main: isDark ? '#FBBF24' : '#B45309' },
      error: { main: isDark ? '#FB7185' : '#B91C1C' },
      info: { main: isDark ? '#98A6A1' : '#5C6B66' },
      background: { default: bgDefault, paper: bgPaper },
      divider: borderColor,
      text: { primary: textPrimary, secondary: textSecondary },
      action: {
        hover: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(17, 25, 23, 0.04)',
        selected: alpha(BRAND_ACCENT, isDark ? 0.24 : 0.10),
      },
    },
    shape: { borderRadius: 12 },
    typography: {
      fontFamily:
        '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
      fontSize: 14,
      fontWeightRegular: 400,
      fontWeightMedium: 500,
      fontWeightBold: 600,
      // Strict 12, 14, 16, 20, 24px scale
      h4: { fontSize: '1.5rem', fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.25 }, // 24px
      h5: { fontSize: '1.25rem', fontWeight: 600, letterSpacing: '-0.015em', lineHeight: 1.3 }, // 20px
      h6: { fontSize: '1rem', fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.35 }, // 16px
      subtitle1: { fontSize: '1rem', fontWeight: 600, lineHeight: 1.4 }, // 16px
      subtitle2: { fontSize: '0.875rem', fontWeight: 600, lineHeight: 1.4 }, // 14px
      body1: { fontSize: '1rem', fontWeight: 400, lineHeight: 1.5 }, // 16px
      body2: { fontSize: '0.875rem', fontWeight: 400, lineHeight: 1.45 }, // 14px
      caption: { fontSize: '0.75rem', fontWeight: 400, lineHeight: 1.4 }, // 12px (floor)
      button: { textTransform: 'none', fontWeight: 600, fontSize: '0.875rem', lineHeight: 1.4 }, // 14px
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            backgroundColor: bgDefault,
            color: textPrimary,
            fontSize: '0.875rem',
          },
          '::selection': { backgroundColor: alpha(BRAND_ACCENT, 0.25) },
          ':focus-visible': {
            outline: `2px solid ${accentText}`,
            outlineOffset: 2,
            borderRadius: 8,
          },
          '@media (prefers-reduced-motion: reduce)': {
            '*, *::before, *::after': {
              transitionDuration: '0.01ms !important',
              animationDuration: '0.01ms !important',
              animationIterationCount: '1 !important',
              scrollBehavior: 'auto !important',
            },
          },
        },
      },
      MuiGrid: {
        styleOverrides: {
          container: { width: '100%', marginLeft: 0, marginRight: 0 },
        },
      },
      MuiSvgIcon: {
        styleOverrides: {
          root: { fontSize: '1.25rem' },
          fontSizeSmall: { fontSize: '1.125rem' },
          fontSizeLarge: { fontSize: '1.5rem' },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            borderRadius: 12,
            minHeight: 44,
            paddingLeft: 16,
            paddingRight: 16,
            fontSize: '0.875rem',
            fontWeight: 600,
            transition: 'background-color 150ms ease, border-color 150ms ease, color 150ms ease',
            '@media (min-width: 768px)': {
              minHeight: 40,
            },
          },
          sizeSmall: {
            minHeight: 44,
            paddingLeft: 12,
            paddingRight: 12,
            fontSize: '0.875rem',
            '@media (min-width: 768px)': {
              minHeight: 36,
            },
          },
          sizeLarge: {
            minHeight: 48,
            fontSize: '1rem',
          },
          containedPrimary: {
            backgroundColor: BRAND_ACCENT,
            color: '#FFFFFF',
            '&:hover': { backgroundColor: '#185248' },
          },
          outlined: {
            borderColor: inputBorder,
            backgroundColor: 'transparent',
            '&:hover': { borderColor: accentText, backgroundColor: alpha(BRAND_ACCENT, 0.06) },
          },
          outlinedPrimary: isDark ? { color: '#F2F5F4', borderColor: inputBorder } : {},
          textPrimary: isDark ? { color: accentText } : {},
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            minWidth: 44,
            minHeight: 44,
            padding: 10,
            transition: 'background-color 150ms ease, color 150ms ease',
            '&:hover': { backgroundColor: alpha(BRAND_ACCENT, 0.10), color: accentText },
          },
        },
      },
      MuiTextField: {
        defaultProps: { fullWidth: true, variant: 'outlined' },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          input: {
            fontSize: '1rem', // 16px prevents iOS Safari zoom on focus
            padding: '12px 14px',
            '@media (min-width: 768px)': {
              fontSize: '0.875rem',
              padding: '10px 14px',
            },
          },
          root: {
            borderRadius: 12,
            minHeight: 48,
            backgroundColor: isDark ? '#0F1311' : '#FFFFFF',
            '& .MuiOutlinedInput-notchedOutline': { borderColor: inputBorder },
            '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: accentText },
            '&.Mui-focused': {
              boxShadow: `0 0 0 3px ${alpha(BRAND_ACCENT, 0.18)}`,
              '& .MuiOutlinedInput-notchedOutline': { borderColor: accentText, borderWidth: 1.5 },
            },
            '@media (min-width: 768px)': {
              minHeight: 42,
            },
          },
        },
      },
      MuiInputLabel: {
        styleOverrides: {
          root: {
            fontSize: '0.875rem',
            '&.Mui-focused': { color: accentText },
          },
        },
      },
      MuiFormHelperText: {
        styleOverrides: {
          root: { fontSize: '0.75rem', marginLeft: 4 },
        },
      },
      MuiFormControl: { defaultProps: { fullWidth: true } },
      MuiListItemButton: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            minHeight: 48,
            paddingLeft: 12,
            paddingRight: 12,
          },
        },
      },
      MuiChip: {
        defaultProps: { size: 'small' },
        styleOverrides: {
          root: {
            borderRadius: 999,
            fontWeight: 600,
            fontSize: '0.75rem', // 12px floor
            height: 26,
          },
          label: { padding: '0 10px', lineHeight: 1.2 },
          icon: { fontSize: '0.875rem' },
          outlined: { borderColor, backgroundColor: 'transparent' },
        },
      },
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: {
            backgroundColor: bgPaper,
            backgroundImage: 'none',
            border: `1px solid ${borderColor}`,
            borderRadius: 16,
            boxShadow: isDark ? '0 1px 2px rgba(0, 0, 0, 0.25)' : '0 1px 2px rgba(17, 25, 23, 0.04)',
          },
        },
      },
      MuiCardContent: {
        styleOverrides: {
          root: {
            padding: 16,
            '&:last-child': { paddingBottom: 16 },
          },
        },
      },
      MuiPaper: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: { backgroundImage: 'none' },
          outlined: { borderColor, backgroundColor: bgPaper },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            backgroundColor: bgPaper,
            borderRadius: 16,
            border: `1px solid ${borderColor}`,
            boxShadow: isDark ? '0 20px 48px rgba(0,0,0,0.6)' : '0 20px 48px rgba(17,25,23,0.14)',
          },
        },
      },
      MuiDrawer: {
        styleOverrides: {
          paper: {
            backgroundColor: bgPaper,
            backgroundImage: 'none',
            borderColor,
          },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            backgroundColor: bgPaper,
            border: `1px solid ${borderColor}`,
            borderRadius: 12,
            boxShadow: isDark ? '0 12px 32px rgba(0,0,0,0.5)' : '0 12px 32px rgba(17,25,23,0.10)',
          },
        },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: {
            minHeight: 44,
            fontSize: '0.875rem',
          },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            minHeight: 44,
            fontSize: '0.875rem',
            textTransform: 'none',
            fontWeight: 500,
            '&.Mui-selected': { fontWeight: 600, color: accentText },
          },
        },
      },
      MuiTabs: {
        styleOverrides: {
          indicator: {
            height: 2.5,
            borderRadius: 2,
            backgroundColor: accentText,
          },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          head: {
            fontWeight: 600,
            fontSize: '0.75rem',
            color: textSecondary,
            backgroundColor: bgSubtle,
            borderBottom: `1px solid ${borderColor}`,
          },
        },
      },
      MuiSkeleton: {
        styleOverrides: {
          root: {
            backgroundColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(17,25,23,0.07)',
          },
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            fontSize: '0.875rem',
          },
        },
      },
    },
  });
}

export default createAppTheme('light');
