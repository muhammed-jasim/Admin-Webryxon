import { useEffect, useState, type FormEvent } from 'react';
import {
  Alert,
  Button,
  Divider,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import { useDispatch } from 'react-redux';
import type { AppDispatch } from '../../app/store';
import { showSnackbar } from '../../app/uiSlice';
import api, { extractErrorMessage } from '../../services/api';
import { BottomSheet, FormField } from '../../components/ui';
import { useConfirm } from '../../components/common/ConfirmDialog';
import { getEnvironmentLabel } from '../../utils/products';
import type { Product, ProductEnvironment } from '../../types/api';

const KNOWN_FLAGS = [
  { key: 'platform_api', label: 'Platform API' },
  { key: 'manual_plan_requests', label: 'Manual plan requests' },
  { key: 'sync_enabled', label: 'Mirror sync enabled' },
];

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

interface ServerFormSheetProps {
  open: boolean;
  onClose: () => void;
  /** Pass an existing Product to edit, or null/undefined to create a new server. */
  server?: Product | null;
  /** Optional default product name prefix when adding an environment inside a product. */
  defaultNamePrefix?: string;
  /** Optional default adapter key when adding an environment inside a product. */
  defaultAdapterKey?: string;
  onSaved: (saved: Product) => void;
}

export default function ServerFormSheet({
  open,
  onClose,
  server,
  defaultNamePrefix,
  defaultAdapterKey,
  onSaved,
}: ServerFormSheetProps) {
  const dispatch = useDispatch<AppDispatch>();
  const confirm = useConfirm();
  const isEdit = Boolean(server);

  const [adapterKey, setAdapterKey] = useState<'erp' | 'speak'>('erp');
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [environment, setEnvironment] = useState<ProductEnvironment>('test');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [status, setStatus] = useState<Product['status']>('active');
  const [sortOrder, setSortOrder] = useState('0');
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (server) {
      setAdapterKey(server.adapter_key === 'speak' ? 'speak' : 'erp');
      setName(server.name);
      setSlug(server.slug);
      setSlugTouched(true);
      setDescription(server.description || '');
      setEnvironment(server.environment || 'production');
      setBaseUrl(server.base_url || '');
      setApiKey('');
      setStatus(server.status);
      setSortOrder(String(server.sort_order ?? 0));
      setFlags(server.feature_flags ?? {});
    } else {
      const nextAdapter: 'erp' | 'speak' =
        defaultAdapterKey === 'speak' || (defaultNamePrefix || '').toLowerCase().includes('speak')
          ? 'speak'
          : 'erp';
      setAdapterKey(nextAdapter);
      const initialName = defaultNamePrefix ? `${defaultNamePrefix} — Test` : '';
      setName(initialName);
      setSlug(initialName ? slugify(initialName) : '');
      setSlugTouched(false);
      setDescription('');
      setEnvironment('test');
      setBaseUrl('');
      setApiKey('');
      setStatus('active');
      setSortOrder('0');
      setFlags({
        platform_api: true,
        manual_plan_requests: nextAdapter === 'erp',
        sync_enabled: true,
      });
    }
  }, [open, server, defaultNamePrefix, defaultAdapterKey]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Server name is required.');
      return;
    }
    if (!isEdit && !slug.trim()) {
      setError('Slug is required.');
      return;
    }

    if (isEdit && server && (environment === 'production' || server.environment === 'production') && status !== 'active') {
      const envLabel = getEnvironmentLabel(environment, baseUrl);
      const ok = await confirm({
        title: `Set ${name.trim()} to ${status}?`,
        scope: `${name.trim()} · ${envLabel}`,
        message: 'Changing a production server away from Active may pause syncing and admin operations.',
        confirmLabel: 'Save change',
        destructive: true,
      });
      if (!ok) return;
    }

    setSaving(true);
    try {
      if (isEdit && server) {
        const payload: Record<string, unknown> = {
          name: name.trim(),
          description: description.trim(),
          status,
          environment,
          base_url: baseUrl.trim(),
          sort_order: Math.max(0, Math.trunc(Number(sortOrder) || 0)),
          feature_flags: flags,
        };
        if (apiKey.trim()) payload.api_key = apiKey.trim();
        const res = await api.patch<Product>(`/products/${server.slug}/`, payload);
        dispatch(showSnackbar({ message: 'Server updated.', severity: 'success' }));
        onSaved(res.data);
        onClose();
      } else {
        const res = await api.post<Product>('/products/', {
          name: name.trim(),
          slug: slug.trim(),
          description: description.trim(),
          base_url: baseUrl.trim(),
          api_key: apiKey.trim() || undefined,
          status,
          environment,
          adapter_key: adapterKey,
          sort_order: Math.max(0, Math.trunc(Number(sortOrder) || 0)),
        });
        dispatch(showSnackbar({ message: `${res.data.name} added.`, severity: 'success' }));
        onSaved(res.data);
        onClose();
      }
    } catch (err) {
      setError(extractErrorMessage(err, isEdit ? 'Could not update server.' : 'Could not create server.'));
    } finally {
      setSaving(false);
    }
  };

  const formId = 'server-form-sheet';
  const extraFlags = Object.entries(flags).filter(
    ([key]) => !KNOWN_FLAGS.some((known) => known.key === key)
  );

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit server' : 'Add server'}
      subtitle={isEdit && server ? `${server.name} · ${getEnvironmentLabel(server.environment, server.base_url)}` : 'Connect a product environment'}
      footer={
        <>
          <Button variant="outlined" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="contained" disabled={saving}>
            {saving ? 'Saving…' : isEdit ? 'Save' : 'Create'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}

          {!isEdit && (
            <FormField
              select
              label="Product type"
              value={adapterKey}
              onChange={(e) => {
                const next = e.target.value === 'speak' ? 'speak' : 'erp';
                setAdapterKey(next);
                if (!slugTouched && !name.trim()) {
                  setName(next === 'speak' ? 'Webryxon Speak — Production' : 'Webryxon ERP — Production');
                }
              }}
              helperText="Select which Webryxon product API this server connects to."
            >
              <MenuItem value="erp">Webryxon ERP</MenuItem>
              <MenuItem value="speak">Webryxon Speak</MenuItem>
            </FormField>
          )}

          <FormField
            select
            label="Environment"
            value={environment}
            onChange={(e) => setEnvironment(e.target.value as ProductEnvironment)}
            helperText="Production = live customers. Test / Development = local or sandbox."
          >
            <MenuItem value="production">Production</MenuItem>
            <MenuItem value="test">Test / Local</MenuItem>
            <MenuItem value="staging">Staging</MenuItem>
            <MenuItem value="development">Development</MenuItem>
          </FormField>

          <FormField
            label="Server name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!isEdit && !slugTouched) setSlug(slugify(e.target.value));
            }}
            placeholder={
              adapterKey === 'speak' ? 'Webryxon Speak — Production' : 'Webryxon ERP — Production'
            }
            required
          />

          {!isEdit && (
            <FormField
              label="Slug"
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              placeholder={adapterKey === 'speak' ? 'speak' : 'erp-prod'}
              helperText="Lowercase letters, numbers, and dashes."
              required
            />
          )}

          <FormField
            label="API base URL"
            type="url"
            inputMode="url"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder={
              adapterKey === 'speak'
                ? 'https://webryxon-speak-api.onrender.com/api/platform/v1'
                : 'https://webryxon-erp.onrender.com/api/platform/v1'
            }
          />

          <FormField
            label={isEdit ? 'New API key (blank keeps current)' : 'API key (optional)'}
            type="password"
            autoComplete="new-password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            helperText={
              isEdit && server?.has_api_key
                ? `Current key: ${server.api_key_masked}`
                : 'Stored encrypted on the server.'
            }
          />

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <FormField
              select
              label="Status"
              value={status}
              onChange={(e) => setStatus(e.target.value as Product['status'])}
            >
              <MenuItem value="active">Active</MenuItem>
              <MenuItem value="maintenance">Maintenance</MenuItem>
              <MenuItem value="inactive">Inactive</MenuItem>
            </FormField>

            <FormField
              label="Sort order"
              type="number"
              inputMode="numeric"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              slotProps={{ htmlInput: { min: 0 } }}
            />
          </Stack>

          <FormField
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            multiline
            minRows={2}
          />

          {isEdit && (
            <>
              <Divider />
              <Stack spacing={0.5}>
                <Typography variant="subtitle2">Features</Typography>
                {KNOWN_FLAGS.map((flag) => (
                  <FormControlLabel
                    key={flag.key}
                    control={
                      <Switch
                        checked={Boolean(flags[flag.key])}
                        onChange={(e) =>
                          setFlags((prev) => ({ ...prev, [flag.key]: e.target.checked }))
                        }
                      />
                    }
                    label={<Typography variant="body2">{flag.label}</Typography>}
                    sx={{ minHeight: 44 }}
                  />
                ))}
                {extraFlags.map(([key, enabled]) => (
                  <FormControlLabel
                    key={key}
                    control={
                      <Switch
                        checked={Boolean(enabled)}
                        onChange={(e) =>
                          setFlags((prev) => ({ ...prev, [key]: e.target.checked }))
                        }
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                        {key}
                      </Typography>
                    }
                    sx={{ minHeight: 44 }}
                  />
                ))}
              </Stack>
            </>
          )}
        </Stack>
      </form>
    </BottomSheet>
  );
}
