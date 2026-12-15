import type { ReactNode } from 'react';
import { Box, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import AppsOutlinedIcon from '@mui/icons-material/AppsOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import SyncOutlinedIcon from '@mui/icons-material/SyncOutlined';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import logoUrl from '../../assets/webryxon-logo.png';

/**
 * Auth split layout: brand panel (≥md) with product story + form panel.
 * Mobile keeps a compact gradient brand strip on top of the form.
 */
export default function AuthLayout({ children, title, subtitle }: { children: ReactNode; title: string; subtitle?: string }) {
  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', bgcolor: 'background.default' }}>
      {/* Brand panel — desktop */}
      <Box
        sx={{
          display: { xs: 'none', md: 'flex' },
          flex: '1 1 46%',
          flexDirection: 'column',
          justifyContent: 'space-between',
          p: 5,
          color: '#ffffff',
          background:
            '#1F665A',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <Stack spacing={4} sx={{ position: 'relative', maxWidth: 520 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box
              component="img"
              src={logoUrl}
              alt="Webryxon"
              sx={{
                width: 46,
                height: 46,
                borderRadius: 3,
                display: 'block',
                boxShadow: '0 8px 22px rgba(0,0,0,0.35)',
              }}
            />
            <Stack spacing={0}>
              <Typography variant="h6" sx={{ color: '#ffffff', lineHeight: 1.2 }}>
                Webryxon Admin
              </Typography>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.75)' }}>
                Master control center
              </Typography>
            </Stack>
          </Stack>

          <Stack spacing={2}>
            <Typography variant="h4" sx={{ color: '#ffffff', maxWidth: 460 }}>
              One panel for every Webryxon product.
            </Typography>
            <Typography variant="body1" sx={{ color: 'rgba(255,255,255,0.82)', maxWidth: 440 }}>
              Manage companies, users, plans, subscriptions and payments across products — starting with
              Webryxon ERP — from a single secure console.
            </Typography>
          </Stack>

          <Stack spacing={1.75}>
            {[
              { icon: <StorefrontOutlinedIcon fontSize="small" />, text: 'Webryxon ERP tenants, plans & subscriptions in sync' },
              { icon: <SyncOutlinedIcon fontSize="small" />, text: 'Live product sync with health monitoring' },
              { icon: <LockOutlinedIcon fontSize="small" />, text: 'Invitation-only admins, TOTP 2FA & full audit trail' },
            ].map((row) => (
              <Stack key={row.text} direction="row" spacing={1.5} alignItems="center">
                <Box
                  sx={{
                    width: 34,
                    height: 34,
                    borderRadius: 2,
                    bgcolor: 'rgba(255,255,255,0.14)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {row.icon}
                </Box>
                <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.9)' }}>
                  {row.text}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </Stack>

        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ position: 'relative' }}>
          <Chip
            icon={<AppsOutlinedIcon fontSize="small" />}
            label="Webryxon ERP · Live"
            sx={{ bgcolor: 'rgba(255,255,255,0.16)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.35)', fontWeight: 600 }}
          />
          <Chip
            label="More products soon"
            variant="outlined"
            sx={{ color: 'rgba(255,255,255,0.85)', borderColor: 'rgba(255,255,255,0.4)' }}
          />
        </Stack>
      </Box>

      {/* Form panel */}
      <Box
        sx={{
          flex: '1 1 54%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          p: { xs: 2, sm: 4 },
          pt: { xs: 'var(--safe-area-top)', md: 4 },
          pb: 'var(--safe-area-bottom)',
          overflowY: 'auto',
        }}
      >
        {/* Mobile brand strip */}
        <Stack spacing={2.5} sx={{ width: '100%', maxWidth: 440 }}>
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ display: { xs: 'flex', md: 'none' }, justifyContent: 'center' }}>
            <Box
              component="img"
              src={logoUrl}
              alt="Webryxon"
              sx={{
                width: 44,
                height: 44,
                borderRadius: 3,
                display: 'block',
                boxShadow: '0 6px 18px rgba(31,102,90,0.45)',
              }}
            />
            <Stack spacing={0}>
              <Typography variant="h6" lineHeight={1.2}>
                Webryxon Admin
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Master control center
              </Typography>
            </Stack>
          </Stack>

          <Card>
            <CardContent sx={{ p: { xs: 2.5, sm: 3.5 } }}>
              <Stack spacing={2.5}>
                <Stack spacing={0.5}>
                  <Typography variant="h5">{title}</Typography>
                  {subtitle && (
                    <Typography variant="body2" color="text.secondary">
                      {subtitle}
                    </Typography>
                  )}
                </Stack>
                {children}
              </Stack>
            </CardContent>
          </Card>
          <Typography variant="caption" color="text.secondary" textAlign="center">
            Admin accounts are created by invitation only. There is no public sign-up.
          </Typography>
        </Stack>
      </Box>
    </Box>
  );
}
