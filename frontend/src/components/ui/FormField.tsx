import { TextField, type TextFieldProps } from '@mui/material';

/**
 * Reusable mobile-friendly form field:
 * - Outlined input with >= 16px text on mobile (prevents iOS auto-zoom).
 * - Min 48px touch target.
 */
export default function FormField(props: TextFieldProps) {
  return (
    <TextField
      fullWidth
      variant="outlined"
      {...props}
      slotProps={{
        ...props.slotProps,
        inputLabel: {
          ...props.slotProps?.inputLabel,
        },
      }}
    />
  );
}
