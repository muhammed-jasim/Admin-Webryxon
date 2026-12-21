import { Alert, Snackbar } from '@mui/material';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { hideSnackbar } from '../../app/uiSlice';

export default function NotificationStack() {
  const dispatch = useDispatch<AppDispatch>();
  const snackbar = useSelector((state: RootState) => state.ui.snackbar);

  return (
    <Snackbar
      key={snackbar.snackKey}
      open={snackbar.open}
      autoHideDuration={4000}
      onClose={() => dispatch(hideSnackbar())}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      sx={{ bottom: { xs: 'calc(84px + var(--safe-area-bottom))', md: 24 } }}
    >
      <Alert
        onClose={() => dispatch(hideSnackbar())}
        severity={snackbar.severity}
        variant="filled"
        sx={{ width: '100%', maxWidth: 440, borderRadius: '12px' }}
      >
        {snackbar.message}
      </Alert>
    </Snackbar>
  );
}
