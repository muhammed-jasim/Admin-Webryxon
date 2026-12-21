import type { ReactNode } from 'react';
import { alpha, Box, Card, CardContent, IconButton, Stack, Tooltip, Typography, useTheme } from '@mui/material';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import HubOutlinedIcon from '@mui/icons-material/HubOutlined';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { setThemeMode } from '../../app/uiSlice';
import logoUrl from '../../assets/webryxon-logo.png';

const HIGHLIGHTS = [
  {
    icon: HubOutlinedIcon,
    title: 'Unified product control',
    desc: 'Manage tenants, plans, and sync health across every Webryxon service.',
  },
  {
    icon: VerifiedUserOutlinedIcon,
    title: 'Role-scoped & 2FA enforced',
    desc: 'Every action is gated by role permissions and authenticator verification.',
  },
  {
    icon: HistoryOutlinedIcon,
    title: 'Complete audit trail',
    desc: 'Before-and-after snapshots logged for every subscription and account change.',
  },
];

/**
 * Responsive auth shell:
 * - Mobile / tablet (< md): centered single-column layout with safe-area padding,
 *   centered brand lockup, top-right theme toggle, and thumb-friendly card surface.
 * - Desktop (>= md): split view with Webryxon brand panel on the left and
 *   focused centered auth workspace on the right.
 */
export default function AuthLayout({
  children,
  title,
  subtitle,
}: {
  children: ReactNode;
  title: string;
  subtitle?: string;
}) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const dispatch = useDispatch<AppDispatch>();
  const themeMode = useSelector((state: RootState) => state.ui.themeMode);

  const nextMode = isDark ? 'light' : 'dark';
  const toggleTheme = () => dispatch(setThemeMode(nextMode));

  return (
    <Box
      sx={{
        minHeight: '100dvh',
        width: '100%',
        display: 'grid',
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr)',
          md: 'minmax(380px, 44%) minmax(0, 1fr)',
          lg: 'minmax(440px, 46%) minmax(0, 1fr)',
        },
        bgcolor: 'background.default',
      }}
    >
      {/* Desktop Left Brand Panel */}
      <Box
        component="aside"
        aria-label="Webryxon Admin overview"
        sx={{
          display: { xs: 'none', md: 'flex' },
          flexDirection: 'column',
          justifyContent: 'space-between',
          position: 'relative',
          overflow: 'hidden',
          p: { md: 4, lg: 6 },
          color: '#F2F7F5',
          background: 'linear-gradient(155deg, #174C43 0%, #113932 52%, #0B2520 100%)',
          borderRight: '1px solid',
          borderColor: alpha('#FFFFFF', 0.08),
          '&::before': {
            content: '""',
            position: 'absolute',
            inset: 0,
            backgroundImage:
              'radial-gradient(circle at 18% 18%, rgba(69, 181, 159, 0.22) 0%, transparent 48%), radial-gradient(circle at 85% 82%, rgba(31, 102, 90, 0.35) 0%, transparent 52%)',
            pointerEvents: 'none',
          },
          '&::after': {
            content: '""',
            position: 'absolute',
            inset: 0,
            backgroundImage: 'radial-gradient(rgba(255, 255, 255, 0.07) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
            maskImage: 'linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0.08) 100%)',
            pointerEvents: 'none',
          },
        }}
      >
        {/* Top brand mark */}
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ position: 'relative', zIndex: 1 }}>
          <Box
            component="img"
            src={logoUrl}
            alt="Webryxon"
            sx={{
              width: 42,
              height: 42,
              borderRadius: '12px',
              display: 'block',
              boxShadow: '0 6px 18px rgba(0, 0, 0, 0.28)',
            }}
          />
          <Stack spacing={0}>
            <Typography variant="h6" sx={{ color: '#FFFFFF', lineHeight: 1.2 }}>
              Webryxon Admin
            </Typography>
            <Typography variant="caption" sx={{ color: 'rgba(242, 247, 245, 0.72)' }}>
              Master Control Center
            </Typography>
          </Stack>
        </Stack>

        {/* Middle hero & highlights */}
        <Stack spacing={4} sx={{ position: 'relative', zIndex: 1, maxWidth: 440, my: 'auto', py: 4 }}>
          <Stack spacing={1.5}>
            <Box
              sx={{
                display: 'inline-flex',
                alignSelf: 'flex-start',
                px: 1.25,
                py: 0.5,
                borderRadius: '999px',
                bgcolor: 'rgba(69, 181, 159, 0.16)',
                border: '1px solid rgba(69, 181, 159, 0.35)',
              }}
            >
              <Typography variant="caption" sx={{ color: '#8DE2CE', fontWeight: 600, letterSpacing: '0.02em' }}>
                Internal Operations Console
              </Typography>
            </Box>
            <Typography
              variant="h4"
              sx={{
                color: '#FFFFFF',
                fontSize: { md: '1.625rem', lg: '1.875rem' },
                lineHeight: 1.22,
                letterSpacing: '-0.025em',
              }}
            >
              One calm workspace for every Webryxon product.
            </Typography>
            <Typography variant="body2" sx={{ color: 'rgba(242, 247, 245, 0.78)', lineHeight: 1.6 }}>
              Inspect tenant health, adjust plans and trials, and manage platform access with write-through precision.
            </Typography>
          </Stack>

          <Stack spacing={2}>
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <Stack
                  key={item.title}
                  direction="row"
                  spacing={1.5}
                  alignItems="flex-start"
                  sx={{
                    p: 1.5,
                    borderRadius: '14px',
                    bgcolor: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    backdropFilter: 'blur(6px)',
                  }}
                >
                  <Box
                    sx={{
                      width: 36,
                      height: 36,
                      borderRadius: '10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      bgcolor: 'rgba(69, 181, 159, 0.18)',
                      color: '#8DE2CE',
                    }}
                  >
                    <Icon fontSize="small" />
                  </Box>
                  <Stack spacing={0.25}>
                    <Typography variant="subtitle2" sx={{ color: '#FFFFFF', fontWeight: 600 }}>
                      {item.title}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'rgba(242, 247, 245, 0.74)', lineHeight: 1.45 }}>
                      {item.desc}
                    </Typography>
                  </Stack>
                </Stack>
              );
            })}
          </Stack>
        </Stack>

        {/* Bottom security note */}
        <Typography
          variant="caption"
          sx={{ position: 'relative', zIndex: 1, color: 'rgba(242, 247, 245, 0.6)' }}
        >
          Invitation-only access · TOTP 2FA &amp; session idle lock enabled
        </Typography>
      </Box>

      {/* Right Auth Workspace (Centered on Mobile & Desktop) */}
      <Box
        sx={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100dvh',
          width: '100%',
          px: { xs: 2, sm: 3, md: 5 },
          pt: { xs: 'calc(56px + var(--safe-area-top))', md: 'calc(24px + var(--safe-area-top))' },
          pb: { xs: 'calc(56px + var(--safe-area-bottom))', md: 'calc(24px + var(--safe-area-bottom))' },
          backgroundImage: {
            xs: `radial-gradient(circle at 50% 0%, ${alpha(
              theme.palette.primary.main,
              isDark ? 0.18 : 0.1
            )} 0%, transparent 52%)`,
            md: 'none',
          },
        }}
      >
        {/* Top-right Theme Toggle */}
        <Box
          sx={{
            position: 'absolute',
            top: { xs: 'calc(14px + var(--safe-area-top))', md: 'calc(20px + var(--safe-area-top))' },
            right: { xs: 16, sm: 24, md: 32 },
            zIndex: 2,
          }}
        >
          <Tooltip title={`Switch to ${nextMode} mode (current: ${themeMode})`}>
            <IconButton
              aria-label={`Switch to ${nextMode} mode`}
              onClick={toggleTheme}
              size="small"
              sx={{
                border: '1px solid',
                borderColor: 'divider',
                bgcolor: 'background.paper',
              }}
            >
              {isDark ? <LightModeOutlinedIcon fontSize="small" /> : <DarkModeOutlinedIcon fontSize="small" />}
            </IconButton>
          </Tooltip>
        </Box>

        {/* Centered Brand Lockup (Mobile) + Auth Card */}
        <Stack
          spacing={{ xs: 2.5, sm: 3 }}
          alignItems="center"
          sx={{ width: '100%', maxWidth: 420, mx: 'auto' }}
        >
          {/* Mobile Brand Header (Centered) */}
          <Stack
            direction="row"
            spacing={1.5}
            alignItems="center"
            justifyContent="center"
            sx={{ display: { xs: 'flex', md: 'none' }, width: '100%' }}
          >
            <Box
              component="img"
              src={logoUrl}
              alt="Webryxon"
              sx={{
                width: 40,
                height: 40,
                borderRadius: '12px',
                display: 'block',
                boxShadow: isDark ? '0 4px 12px rgba(0,0,0,0.35)' : '0 4px 12px rgba(17,25,23,0.08)',
              }}
            />
            <Stack spacing={0}>
              <Typography variant="h6" sx={{ lineHeight: 1.2 }}>
                Webryxon Admin
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.25 }}>
                Control center
              </Typography>
            </Stack>
          </Stack>

          <Card
            sx={{
              width: '100%',
              borderRadius: '16px',
              boxShadow: isDark
                ? '0 12px 36px rgba(0, 0, 0, 0.35)'
                : '0 12px 36px rgba(17, 25, 23, 0.06)',
            }}
          >
            <CardContent sx={{ p: { xs: 2.5, sm: 3.5 }, '&:last-child': { pb: { xs: 2.5, sm: 3.5 } } }}>
              <Stack spacing={3}>
                <Stack spacing={0.75} sx={{ textAlign: { xs: 'center', md: 'left' } }}>
                  <Typography
                    variant="h4"
                    component="h1"
                    sx={{ fontSize: { xs: '1.375rem', sm: '1.5rem' }, lineHeight: 1.25 }}
                  >
                    {title}
                  </Typography>
                  {subtitle && (
                    <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.5 }}>
                      {subtitle}
                    </Typography>
                  )}
                </Stack>
                {children}
              </Stack>
            </CardContent>
          </Card>

          <Typography
            variant="caption"
            color="text.secondary"
            textAlign="center"
            sx={{ display: { xs: 'block', md: 'none' }, width: '100%' }}
          >
            Invitation-only admin console · 2FA protected
          </Typography>
        </Stack>
      </Box>
    </Box>
  );
}
