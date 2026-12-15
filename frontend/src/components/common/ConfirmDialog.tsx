import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, useMediaQuery, useTheme } from '@mui/material';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';
import { Stack } from '@mui/material';

/**
 * Generalised confirm dialog (from ERP `ConfirmDeleteDialog` provider pattern).
 * Usage: const confirm = useConfirm(); if (await confirm({ title, message, destructive: true })) ...
 */
export interface ConfirmOptions {
  title: string;
  message?: string;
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
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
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
      <Dialog open={Boolean(pending)} onClose={() => handleClose(false)} maxWidth="xs" fullWidth fullScreen={fullScreen}>
        {opts && (
          <>
            <DialogTitle>
              <Stack direction="row" spacing={1} alignItems="center">
                {opts.destructive && <WarningAmberOutlinedIcon color="error" fontSize="small" />}
                {opts.title}
              </Stack>
            </DialogTitle>
            {opts.message && (
              <DialogContent>
                <DialogContentText>{opts.message}</DialogContentText>
              </DialogContent>
            )}
            <DialogActions sx={{ px: 3, pb: 2 }}>
              <Button onClick={() => handleClose(false)}>{opts.cancelLabel ?? 'Cancel'}</Button>
              <Button
                onClick={() => handleClose(true)}
                color={opts.destructive ? 'error' : 'primary'}
                variant="contained"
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
