import { Box, Divider, Drawer, ListItemButton, ListItemIcon, ListItemText, Stack, Typography } from '@mui/material';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import { NavContent } from './DesktopSidebar';

/** Slide-up sheet for secondary navigation on mobile. */
export default function MoreDrawer({
  open,
  onClose,
  onLogout,
}: {
  open: boolean;
  onClose: () => void;
  onLogout: () => void;
}) {
  return (
    <Drawer
      anchor="bottom"
      open={open}
      onClose={onClose}
      sx={{
        display: { xs: 'block', md: 'none' },
        '& .MuiDrawer-paper': {
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          borderTop: '1px solid',
          borderLeft: 'none',
          borderRight: 'none',
          maxHeight: '82vh',
          pb: 'var(--safe-area-bottom)',
        },
      }}
    >
      <Box sx={{ width: 40, height: 4, borderRadius: 999, bgcolor: 'divider', mx: 'auto', mt: 1.25, mb: 0.5 }} />
      <Stack spacing={0.5} sx={{ py: 1, overflowY: 'auto' }}>
        <Typography variant="subtitle2" sx={{ px: 2.5, pt: 1 }}>
          Menu
        </Typography>
        <NavContent onNavigate={onClose} />
        <Divider sx={{ mx: 2.5, my: 0.5 }} />
        <ListItemButton
          onClick={() => {
            onClose();
            onLogout();
          }}
          sx={{ mx: 1.5, borderRadius: 2.5, minHeight: 48 }}
        >
          <ListItemIcon sx={{ minWidth: 38, color: 'error.main' }}>
            <LogoutOutlinedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Log out" primaryTypographyProps={{ color: 'error.main' }} />
        </ListItemButton>
      </Stack>
    </Drawer>
  );
}
