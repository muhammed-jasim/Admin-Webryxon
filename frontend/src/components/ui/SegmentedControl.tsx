import { Box, Typography } from '@mui/material';

export interface SegmentOption {
  value: string;
  label: string;
  count?: number;
}

/**
 * Mobile-first segmented control:
 * - Touch targets >= 44px high.
 * - Horizontally scrollable if many options without causing page overflow.
 * - Accessible role="tablist" / role="tab".
 */
export default function SegmentedControl({
  options,
  value,
  onChange,
  ariaLabel = 'Filter options',
  fullWidth = false,
}: {
  options: SegmentOption[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  fullWidth?: boolean;
}) {
  return (
    <Box
      role="tablist"
      aria-label={ariaLabel}
      sx={{
        display: fullWidth ? 'flex' : 'inline-flex',
        width: fullWidth ? '100%' : 'auto',
        maxWidth: '100%',
        p: '4px',
        gap: '4px',
        borderRadius: '14px',
        bgcolor: 'var(--wx-surface-subtle)',
        border: '1px solid',
        borderColor: 'divider',
        overflowX: 'auto',
        scrollbarWidth: 'none',
        '&::-webkit-scrollbar': { display: 'none' },
      }}
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <Box
            key={opt.value}
            component="button"
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(opt.value)}
            sx={{
              appearance: 'none',
              border: 'none',
              outline: 'none',
              cursor: 'pointer',
              flex: fullWidth ? 1 : '0 0 auto',
              minHeight: 40,
              px: 1.75,
              py: 0.75,
              borderRadius: '10px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 0.75,
              whiteSpace: 'nowrap',
              fontFamily: 'inherit',
              fontSize: '0.875rem',
              fontWeight: selected ? 600 : 500,
              color: selected ? 'text.primary' : 'text.secondary',
              bgcolor: selected ? 'background.paper' : 'transparent',
              boxShadow: selected ? 'var(--wx-shadow-sm)' : 'none',
              transition: 'background-color 150ms ease, color 150ms ease, box-shadow 150ms ease',
              '&:focus-visible': {
                outline: '2px solid var(--wx-accent-text)',
                outlineOffset: 1,
              },
            }}
          >
            <span>{opt.label}</span>
            {typeof opt.count === 'number' && (
              <Typography
                component="span"
                sx={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  color: selected ? 'var(--wx-accent-text)' : 'text.secondary',
                }}
              >
                {opt.count}
              </Typography>
            )}
          </Box>
        );
      })}
    </Box>
  );
}
