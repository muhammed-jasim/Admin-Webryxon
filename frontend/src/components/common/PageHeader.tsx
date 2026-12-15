import type { ReactNode } from 'react';
import { Box, Breadcrumbs, Link, Stack, Typography } from '@mui/material';
import { useLocation, useNavigate } from 'react-router-dom';

const SEGMENT_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  users: 'Users',
  products: 'Products',
  security: 'Security',
  setup: '2FA setup',
  erp: 'ERP',
};

function buildCrumbs(pathname: string): Array<{ label: string; path: string | null }> {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) return [{ label: 'Dashboard', path: null }];
  const crumbs: Array<{ label: string; path: string | null }> = [];
  segments.forEach((segment, idx) => {
    const isLast = idx === segments.length - 1;
    const numeric = /^\d+$/.test(segment);
    const label =
      SEGMENT_LABELS[segment] ??
      (numeric
        ? 'Detail'
        : segment
            .split('-')
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join(' '));
    crumbs.push({
      label,
      path: isLast ? null : '/' + segments.slice(0, idx + 1).join('/'),
    });
  });
  return crumbs;
}

export default function PageHeader({
  title,
  subtitle,
  actions,
  breadcrumbs = true,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  breadcrumbs?: boolean;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const crumbs = buildCrumbs(location.pathname);

  return (
    <Stack spacing={1}>
      {breadcrumbs && crumbs.length > 1 && (
        <Breadcrumbs maxItems={3} aria-label="breadcrumb" sx={{ '& .MuiBreadcrumbs-ol': { flexWrap: 'nowrap' } }}>
          {crumbs.map((crumb, idx) =>
            crumb.path ? (
              <Link
                key={idx}
                component="button"
                type="button"
                underline="hover"
                color="text.secondary"
                sx={{ fontSize: '0.75rem', fontWeight: 500, whiteSpace: 'nowrap' }}
                onClick={() => navigate(crumb.path as string)}
              >
                {crumb.label}
              </Link>
            ) : (
              <Typography key={idx} color="text.primary" sx={{ fontSize: '0.75rem', fontWeight: 600, whiteSpace: 'nowrap' }} noWrap>
                {crumb.label}
              </Typography>
            )
          )}
        </Breadcrumbs>
      )}
      <Stack
        direction="row"
        flexWrap="wrap"
        spacing={1.25}
        alignItems="flex-start"
        justifyContent="space-between"
      >
        <Box sx={{ minWidth: 0, flex: '1 1 auto' }}>
          <Typography variant="h5">{title}</Typography>
        </Box>
        {actions && (
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ flexShrink: 0, alignItems: 'center' }}>
            {actions}
          </Stack>
        )}
      </Stack>
      {subtitle && (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{
            // Shown on mobile too — below the title/actions row, full width,
            // clamped to 3 lines so headers stay compact.
            display: '-webkit-box',
            WebkitLineClamp: 3,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {subtitle}
        </Typography>
      )}
    </Stack>
  );
}
