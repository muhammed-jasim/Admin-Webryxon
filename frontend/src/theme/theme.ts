import { alpha, createTheme } from '@mui/material/styles';

/**
 * Webryxon Admin theme (2026 redesign) — central design tokens in one place.
 *
 * Direction: flat brand theme around the exact Webryxon logo color
 * #1F665A — solid primary, plain surfaces blended from it (darkened in
 * dark mode), no gradients or ambient-glow polish.
 * Light mode keeps the same tokens with frosted-white glass.
 * Font: Inter (loaded in index.html). All radii/spacing live here.
 */
export type ThemeMode = 'light' | 'dark';

// Webryxon theme color — exact logo teal, flat (no bright variations/gradients).
export const BRAND_GRADIENT = '#1F665A';
export const BRAND_GRADIENT_SOFT = 'rgba(31, 102, 90, 0.15)';

export function createAppTheme(mode: ThemeMode) {
  const isDark = mode === 'dark';

  // Exact theme color in both modes — no lighter/darker brand variants.
  const primaryMain = '#1F665A';
  const primaryLight = '#1F665A';
  const primaryDark = '#1F665A';

  // Dark theme: FULL neutral dark background (#0A0C0B page, dark charcoal
  // cards) with exact #1F665A used only for accents/fills/borders.
  // Light theme: near-neutral surfaces, exact #1F665A primary.
  const bgDefault = isDark ? '#0A0C0B' : '#F5F7F6';
  const bgPaper = isDark ? '#141816' : '#FFFFFF';
  const bgElevated = isDark ? '#1C211F' : '#E9EFEC';
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(31, 102, 90, 0.16)';
  const inputBorder = isDark ? 'rgba(255, 255, 255, 0.22)' : '#B7C4BF';
  const textPrimary = isDark ? '#FFFFFF' : '#14231F';
  const textSecondary = isDark ? '#9AA5A0' : '#63756E';
  const glass = isDark ? 'rgba(20, 24, 23, 0.85)' : 'rgba(255, 255, 255, 0.85)';
  const glassBorder = isDark ? 'rgba(31, 102, 90, 0.45)' : 'rgba(31, 102, 90, 0.16)';
  const softShadow = isDark
    ? '0 10px 36px rgba(0, 0, 0, 0.45)'
    : '0 10px 34px rgba(31, 102, 90, 0.08)';
  const ambientGlow = 'none';

  return createTheme({
    spacing: 8,
    palette: {
      mode,
      primary: {
        main: primaryMain,
        light: primaryLight,
        dark: primaryDark,
        contrastText: '#FFFFFF',
      },
      secondary: {
        main: '#1F665A',
        light: '#1F665A',
        dark: '#1F665A',
        contrastText: '#FFFFFF',
      },
      success: { main: isDark ? '#34D399' : '#059669' },
      warning: { main: isDark ? '#FBBF24' : '#D97706' },
      error: { main: isDark ? '#FB7185' : '#E11D48' },
      info: { main: isDark ? '#38BDF8' : '#0284C7' },
      background: { default: bgDefault, paper: bgPaper },
      divider: dividerColor,
      text: { primary: textPrimary, secondary: textSecondary },
      action: {
        hover: 'rgba(31, 102, 90, 0.08)',
        selected: alpha(primaryMain, isDark ? 0.35 : 0.12),
      },
    },
    shape: { borderRadius: 10 },
    typography: {
      fontFamily:
        '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
      fontSize: 14,
      fontWeightRegular: 400,
      fontWeightMedium: 500,
      fontWeightBold: 600,
      h4: { fontSize: '1.5rem', fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.25 },
      h5: { fontSize: '1.25rem', fontWeight: 600, letterSpacing: '-0.015em', lineHeight: 1.3 },
      h6: { fontSize: '1rem', fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.35 },
      subtitle1: { fontSize: '0.9375rem', fontWeight: 600 },
      subtitle2: { fontSize: '0.8125rem', fontWeight: 600 },
      body1: { fontSize: '0.875rem', fontWeight: 400, lineHeight: 1.5 },
      body2: { fontSize: '0.8125rem', fontWeight: 400, lineHeight: 1.45 },
      caption: { fontSize: '0.75rem', fontWeight: 400, lineHeight: 1.35 },
      button: { textTransform: 'none', fontWeight: 500, fontSize: '0.8125rem' },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            backgroundColor: bgDefault,
            backgroundImage: ambientGlow,
            backgroundAttachment: 'fixed',
            color: textPrimary,
            transition: 'background-color 150ms ease, color 150ms ease',
          },
          '::selection': { backgroundColor: alpha(primaryMain, 0.35) },
          ':focus-visible': {
            outline: `2px solid ${primaryMain}`,
            outlineOffset: 2,
            borderRadius: 6,
          },
          '*::-webkit-scrollbar': { width: 10, height: 10 },
          '*::-webkit-scrollbar-thumb': {
            backgroundColor: isDark ? 'rgba(31,102,90,0.5)' : '#B7C4BF',
            borderRadius: 8,
            border: '2px solid transparent',
            backgroundClip: 'padding-box',
          },
          '*::-webkit-scrollbar-track': { backgroundColor: 'transparent' },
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
          // Keep Grid gutters internal (no negative-margin bleed/clipping).
          container: { width: '100%', marginLeft: 0, marginRight: 0 },
        },
      },
      MuiButton: {
        defaultProps: { size: 'small', disableElevation: true },
        styleOverrides: {
          root: {
            borderRadius: 10,
            minHeight: 36,
            fontWeight: 500,
            transition: 'all 160ms ease',
            '@media (max-width:600px)': { minHeight: 44 },
          },
          contained: { minHeight: 44 },
          containedPrimary: {
            backgroundImage: BRAND_GRADIENT,
            boxShadow: '0 6px 20px rgba(31,102,90,0.35)',
            '&:hover': {
              backgroundImage: BRAND_GRADIENT,
              boxShadow: '0 8px 26px rgba(31,102,90,0.4)',
            },
          },
          sizeLarge: { minHeight: 44, fontSize: '0.875rem' },
          outlined: {
            borderColor: inputBorder,
            backgroundColor: alpha(bgPaper, isDark ? 0.35 : 0.5),
            '&:hover': { borderColor: primaryMain, backgroundColor: alpha(primaryMain, 0.08) },
          },
          // Exact #1F665A text is unreadable on dark surfaces; outlined
          // primary buttons use white text in dark mode (fills/borders stay exact).
          outlinedPrimary: isDark ? { color: '#FFFFFF' } : {},
        },
      },
      MuiIconButton: {
        defaultProps: { size: 'small' },
        styleOverrides: {
          root: {
            borderRadius: 10,
            transition: 'all 160ms ease',
            '&:hover': { backgroundColor: alpha(primaryMain, 0.10), color: primaryMain },
            '@media (max-width:600px)': { minWidth: 44, minHeight: 44 },
          },
        },
      },
      MuiTextField: { defaultProps: { size: 'small', fullWidth: true, variant: 'outlined' } },
      MuiOutlinedInput: {
        styleOverrides: {
          input: {
            // 16px on mobile stops iOS Safari auto-zoom on focus.
            '@media (max-width:600px)': { fontSize: '1rem' },
          },
          root: {
            borderRadius: 10,
            backgroundColor: isDark ? 'rgba(0,0,0,0.35)' : '#FFFFFF',
            transition: 'border-color 150ms ease, box-shadow 150ms ease',
            '& .MuiOutlinedInput-notchedOutline': { borderColor: inputBorder },
            '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: primaryLight },
            '&.Mui-focused': {
              boxShadow: `0 0 0 3px ${alpha(primaryMain, 0.20)}`,
              '& .MuiOutlinedInput-notchedOutline': { borderColor: primaryMain },
            },
          },
        },
      },
      MuiFormControl: { defaultProps: { size: 'small', fullWidth: true } },
      MuiSelect: { defaultProps: { size: 'small' } },
      MuiTableCell: {
        styleOverrides: {
          head: {
            fontWeight: 600,
            fontSize: '0.75rem',
            letterSpacing: '0.02em',
            color: textSecondary,
            backgroundColor: bgElevated,
            borderBottom: `1px solid ${dividerColor}`,
          },
        },
      },
      MuiListItemButton: {
        styleOverrides: {
          root: {
            borderRadius: 10,
            minHeight: 40,
            '@media (max-width:600px)': { minHeight: 48 },
          },
        },
      },
      MuiChip: {
        defaultProps: { size: 'small' },
        styleOverrides: {
          root: { borderRadius: 999, fontWeight: 500 },
          outlined: { borderColor: glassBorder, backgroundColor: alpha(bgPaper, 0.4) },
        },
      },
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: {
            backgroundColor: glass,
            backgroundImage: 'none',
            backdropFilter: 'blur(14px) saturate(1.5)',
            WebkitBackdropFilter: 'blur(14px) saturate(1.5)',
            border: `1px solid ${glassBorder}`,
            borderRadius: 18,
            boxShadow: softShadow,
            transition: 'border-color 160ms ease, box-shadow 160ms ease, transform 160ms ease',
          },
        },
      },
      MuiCardContent: {
        styleOverrides: {
          root: {
            padding: 16,
            '&:last-child': { paddingBottom: 16 },
            // Tighter inset on phones so card content keeps usable width.
            '@media (max-width:600px)': { padding: 12, '&:last-child': { paddingBottom: 12 } },
          },
        },
      },
      MuiPaper: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: {
            backgroundImage: 'none',
          },
          outlined: { borderColor: glassBorder, backgroundColor: glass },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            backgroundColor: isDark ? 'rgba(20,24,23,0.92)' : 'rgba(255,255,255,0.94)',
            backdropFilter: 'blur(16px) saturate(1.5)',
            WebkitBackdropFilter: 'blur(16px) saturate(1.5)',
            borderRadius: 20,
            border: `1px solid ${glassBorder}`,
            boxShadow: '0 24px 64px rgba(2,4,18,0.45)',
          },
        },
      },
      MuiDrawer: {
        styleOverrides: {
          paper: {
            backgroundColor: glass,
            backgroundImage: 'none',
            backdropFilter: 'blur(18px) saturate(1.5)',
            WebkitBackdropFilter: 'blur(18px) saturate(1.5)',
            borderColor: glassBorder,
          },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            backgroundColor: isDark ? 'rgba(20,24,23,0.94)' : 'rgba(255,255,255,0.96)',
            backdropFilter: 'blur(16px) saturate(1.5)',
            WebkitBackdropFilter: 'blur(16px) saturate(1.5)',
            border: `1px solid ${glassBorder}`,
            borderRadius: 14,
            boxShadow: '0 18px 48px rgba(2,4,18,0.4)',
          },
        },
      },
      MuiPopover: {
        styleOverrides: {
          paper: {
            backgroundColor: isDark ? 'rgba(20,24,23,0.94)' : 'rgba(255,255,255,0.96)',
            backdropFilter: 'blur(16px) saturate(1.5)',
            WebkitBackdropFilter: 'blur(16px) saturate(1.5)',
            border: `1px solid ${glassBorder}`,
            borderRadius: 14,
          },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            minHeight: 40,
            textTransform: 'none',
            fontWeight: 500,
            '&.Mui-selected': { fontWeight: 600, color: primaryMain },
            '@media (max-width:600px)': { minHeight: 48 },
          },
        },
      },
      MuiTabs: {
        styleOverrides: {
          indicator: {
            height: 3,
            borderRadius: 3,
            backgroundImage: BRAND_GRADIENT,
          },
        },
      },
      MuiSkeleton: {
        styleOverrides: {
          root: {
            backgroundColor: isDark ? 'rgba(31,102,90,0.18)' : 'rgba(31,102,90,0.10)',
          },
        },
      },
    },
  });
}

export default createAppTheme('dark');
