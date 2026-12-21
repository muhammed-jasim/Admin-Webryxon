import type { ReactNode } from 'react';
import {
  Box,
  Dialog,
  DialogContent,
  Drawer,
  IconButton,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** Sticky bottom action bar (e.g. Cancel + Save buttons). */
  footer?: ReactNode;
  maxWidth?: 'xs' | 'sm' | 'md';
}

/**
 * Mobile-first Bottom Sheet (renders as a slide-up Drawer on phones,
 * clean centered Dialog on >=md desktop). Supports sticky Save/Cancel bar.
 */
export default function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = 'sm',
}: BottomSheetProps) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  const header = (
    <Box
      sx={{
        px: 2.5,
        pt: isMobile ? 1 : 2,
        pb: 1.5,
        borderBottom: '1px solid',
        borderColor: 'divider',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 1.5,
        flexShrink: 0,
      }}
    >
      <Stack spacing={0.25} sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant="h6" noWrap>
          {title}
        </Typography>
        {subtitle && (
          <Typography variant="caption" color="text.secondary" noWrap>
            {subtitle}
          </Typography>
        )}
      </Stack>
      <IconButton
        aria-label="Close"
        onClick={onClose}
        sx={{ flexShrink: 0, color: 'text.secondary' }}
      >
        <CloseOutlinedIcon fontSize="small" />
      </IconButton>
    </Box>
  );

  const stickyFooter = footer ? (
    <Box
      sx={{
        px: 2.5,
        py: 1.5,
        pb: isMobile ? 'calc(12px + var(--safe-area-bottom))' : 1.5,
        borderTop: '1px solid',
        borderColor: 'divider',
        bgcolor: 'background.paper',
        flexShrink: 0,
        display: 'flex',
        gap: 1.25,
        alignItems: 'center',
        justifyContent: 'flex-end',
        '& > *': {
          flex: isMobile ? 1 : '0 0 auto',
        },
      }}
    >
      {footer}
    </Box>
  ) : null;

  if (isMobile) {
    return (
      <Drawer
        anchor="bottom"
        open={open}
        onClose={onClose}
        slotProps={{
          paper: {
            sx: {
              borderTopLeftRadius: '20px',
              borderTopRightRadius: '20px',
              maxHeight: '92dvh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              borderTop: '1px solid',
              borderColor: 'divider',
            },
          },
        }}
      >
        <Box
          aria-hidden="true"
          sx={{
            width: 36,
            height: 4,
            borderRadius: 999,
            bgcolor: 'divider',
            mx: 'auto',
            mt: 1.25,
            mb: 0.25,
            flexShrink: 0,
          }}
        />
        {header}
        <Box
          sx={{
            flex: 1,
            overflowY: 'auto',
            px: 2.5,
            py: 2,
            pb: footer ? 2 : 'calc(20px + var(--safe-area-bottom))',
          }}
        >
          {children}
        </Box>
        {stickyFooter}
      </Drawer>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth={maxWidth}
      slotProps={{
        paper: {
          sx: {
            maxHeight: '88vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          },
        },
      }}
    >
      {header}
      <DialogContent sx={{ px: 2.5, py: 2, overflowY: 'auto', flex: 1 }}>
        {children}
      </DialogContent>
      {stickyFooter}
    </Dialog>
  );
}
