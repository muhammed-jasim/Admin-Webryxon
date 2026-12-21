import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';

export interface ConfirmOptions {
  title: string;
  message?: string;
  /** Optional product + environment scope shown prominently on risky actions. */
  scope?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn>(async () => false);

export function useConfirm(): ConfirmFn {
  return useContext(ConfirmContext);
}

interface PendingConfirm {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const pendingRef = useRef<PendingConfirm | null>(null);
  pendingRef.current = pending;

  const confirm = useCallback<ConfirmFn>((options) => {
    return new Promise<boolean>((resolve) => {
      setPending({ options, resolve });
    });
  }, []);

  const handleClose = (value: boolean) => {
    pendingRef.current?.resolve(value);
    setPending(null);
  };

  const opts = pending?.options;

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Dialog
        open={Boolean(pending)}
        onClose={() => handleClose(false)}
        maxWidth="xs"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              m: 2,
              borderRadius: '16px',
            },
          },
        }}
      >
        {opts && (
          <>
            <DialogTitle sx={{ pb: 1, fontSize: '1rem', fontWeight: 600 }}>
              <Stack direction="row" spacing={1} alignItems="center">
                {opts.destructive && <WarningAmberOutlinedIcon color="error" fontSize="small" />}
                <span>{opts.title}</span>
              </Stack>
            </DialogTitle>
            {(opts.scope || opts.message) && (
              <DialogContent sx={{ pt: 0.5, pb: 2 }}>
                <Stack spacing={1.25}>
                  {opts.scope && (
                    <Box
                      sx={{
                        px: 1.25,
                        py: 0.75,
                        borderRadius: '10px',
                        bgcolor: 'var(--wx-surface-subtle)',
                        border: '1px solid',
                        borderColor: 'divider',
                      }}
                    >
                      <Typography variant="caption" color="text.secondary" display="block">
                        Target
                      </Typography>
                      <Typography variant="body2" fontWeight={600}>
                        {opts.scope}
                      </Typography>
                    </Box>
                  )}
                  {opts.message && (
                    <Typography variant="body2" color="text.secondary">
                      {opts.message}
                    </Typography>
                  )}
                </Stack>
              </DialogContent>
            )}
            <DialogActions sx={{ px: 2.5, pb: 2.5, pt: 0, gap: 1 }}>
              <Button
                variant="outlined"
                onClick={() => handleClose(false)}
                sx={{ flex: 1, minHeight: 44 }}
              >
                {opts.cancelLabel ?? 'Cancel'}
              </Button>
              <Button
                onClick={() => handleClose(true)}
                color={opts.destructive ? 'error' : 'primary'}
                variant="contained"
                sx={{ flex: 1, minHeight: 44 }}
              >
                {opts.confirmLabel ?? 'Confirm'}
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </ConfirmContext.Provider>
  );
}

export default ConfirmProvider;
