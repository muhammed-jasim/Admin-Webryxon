import { Alert, Button, Chip, Stack, Typography } from '@mui/material';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';

export function downloadBackupCodes(codes: string[]) {
  const text = [
    'Webryxon Admin — backup recovery codes',
    'Store these somewhere safe. Each code works once.',
    '',
    ...codes,
    '',
  ].join('\n');
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'webryxon-admin-backup-codes.txt';
  link.click();
  URL.revokeObjectURL(url);
}

export default function BackupCodesList({ codes }: { codes: string[] }) {
  const copyAll = async () => {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
    } catch {
      // clipboard unavailable (insecure context) — download remains available
    }
  };

  return (
    <Stack spacing={1.5}>
      <Alert severity="warning">
        Save these backup codes now — they are shown only once. Each code can be used a single time if you
        lose access to your authenticator app.
      </Alert>
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        {codes.map((code) => (
          <Chip key={code} label={code} variant="outlined" sx={{ fontFamily: 'monospace', fontSize: '0.8125rem' }} />
        ))}
      </Stack>
      <Stack direction="row" spacing={1}>
        <Button size="small" variant="outlined" startIcon={<ContentCopyOutlinedIcon fontSize="small" />} onClick={copyAll}>
          Copy all
        </Button>
        <Button
          size="small"
          variant="outlined"
          startIcon={<DownloadOutlinedIcon fontSize="small" />}
          onClick={() => downloadBackupCodes(codes)}
        >
          Download
        </Button>
      </Stack>
      <Typography variant="caption" color="text.secondary">
        Tip: store codes in a password manager, not in screenshots.
      </Typography>
    </Stack>
  );
}
