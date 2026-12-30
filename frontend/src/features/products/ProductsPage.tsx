import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Typography,
} from '@mui/material';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import FavoriteOutlinedIcon from '@mui/icons-material/FavoriteOutlined';
import MoreVertOutlinedIcon from '@mui/icons-material/MoreVertOutlined';
import OpenInNewOutlinedIcon from '@mui/icons-material/OpenInNewOutlined';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import SyncOutlinedIcon from '@mui/icons-material/SyncOutlined';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../app/store';
import { setProductEnv, showSnackbar } from '../../app/uiSlice';
import { isSuperAdmin } from '../auth/authSlice';
import api, { extractErrorMessage } from '../../services/api';
import { useTopBar } from '../../components/layout/TopBarContext';
import { AppCard, FabButton, ListRow, StatusBadge } from '../../components/ui';
import { EmptyStateView, ErrorStateView, LoadingView } from '../../components/common/StateViews';
import { formatRelative } from '../../utils/format';
import { getEntityLabels, getEnvironmentLabel, groupProducts, hostOf } from '../../utils/products';
import ServerFormSheet from './ServerFormSheet';
import type { Paginated, Product } from '../../types/api';

/**
 * Products screen:
 * Groups environment servers under their Product family (e.g. Webryxon ERP > Production, Local).
 * Each environment row stays minimal (name, host + sync time, status badge, overflow menu).
 */
export default function ProductsPage() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const user = useSelector((state: RootState) => state.auth.user);
  const canManage = user?.role === 'super_admin' || user?.role === 'admin';
  const canCreate = isSuperAdmin(user);

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busySlug, setBusySlug] = useState<string | null>(null);

  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [menuTarget, setMenuTarget] = useState<{ server: Product; groupKey: string } | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editServer, setEditServer] = useState<Product | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<Paginated<Product>>('/products/', { params: { page_size: 100 } });
      setProducts(res.data.results ?? []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load products.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const topRightAction = useMemo(
    () => (
      <IconButton aria-label="Refresh products" onClick={() => void load()} disabled={loading}>
        <RefreshOutlinedIcon />
      </IconButton>
    ),
    [load, loading]
  );

  useTopBar({
    title: 'Products',
    rightAction: topRightAction,
  });

  const groups = useMemo(() => groupProducts(products), [products]);

  const runAction = async (server: Product, action: 'sync' | 'health-check') => {
    setBusySlug(server.slug);
    try {
      const res = await api.post(`/products/${server.slug}/${action}/`);
      if (action === 'sync') {
        const sync = (res.data as { sync?: { tenants_upserted?: number; plans_upserted?: number } }).sync;
        dispatch(
          showSnackbar({
            message: `Synced ${sync?.tenants_upserted ?? 0} companies and ${sync?.plans_upserted ?? 0} plans.`,
            severity: 'success',
          })
        );
      } else {
        const healthy = (res.data as { healthy?: boolean }).healthy;
        dispatch(
          showSnackbar({
            message: healthy ? `${server.name} is healthy.` : `${server.name} reported an issue.`,
            severity: healthy ? 'success' : 'warning',
          })
        );
      }
      await load();
    } catch (err) {
      dispatch(
        showSnackbar({
          message: extractErrorMessage(err, `${action === 'sync' ? 'Sync' : 'Health check'} failed.`),
          severity: 'error',
        })
      );
    } finally {
      setBusySlug(null);
    }
  };

  if (loading && products.length === 0) {
    return <LoadingView rows={3} />;
  }

  if (error && products.length === 0) {
    return <ErrorStateView message={error} onRetry={() => void load()} />;
  }

  return (
    <Stack spacing={2.5}>
      {groups.length === 0 ? (
        <EmptyStateView
          title="No products yet"
          description="Add a server to connect your first product environment."
          action={
            canCreate ? (
              <Button
                variant="contained"
                onClick={() => {
                  setEditServer(null);
                  setFormOpen(true);
                }}
              >
                Add server
              </Button>
            ) : undefined
          }
        />
      ) : (
        groups.map((group) => {
          const labels = getEntityLabels(group.adapterKey);
          return (
          <Stack key={group.key} spacing={1}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 0.5 }}>
              <Stack spacing={0.25} sx={{ minWidth: 0 }}>
                <Typography variant="h6" noWrap>
                  {group.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {group.summaryText} · {group.totalTenants} {labels.pluralLower}
                </Typography>
              </Stack>
              <Button
                size="small"
                variant="outlined"
                onClick={() => navigate(`/products/group/${group.key}`)}
              >
                Open
              </Button>
            </Stack>

            <AppCard padding={0}>
              {group.servers.map((server, idx) => {
                const envLabel = getEnvironmentLabel(server.environment, server.base_url);
                const statusValue =
                  server.status !== 'active' ? server.status : server.health_status;
                const busy = busySlug === server.slug;

                return (
                  <ListRow
                    key={server.id}
                    title={envLabel}
                    subtitle={`${hostOf(server.base_url)} · ${
                      busy
                        ? 'Updating…'
                        : server.last_synced_at
                          ? `Synced ${formatRelative(server.last_synced_at)}`
                          : 'Not synced yet'
                    }`}
                    badge={<StatusBadge status={statusValue} withDot />}
                    divider={idx < group.servers.length - 1}
                    onClick={() => {
                      dispatch(setProductEnv({ productKey: group.key, env: server.environment }));
                      navigate(`/products/group/${group.key}`);
                    }}
                    trailingAction={
                      <IconButton
                        aria-label={`Actions for ${server.name}`}
                        disabled={busy}
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuAnchor(e.currentTarget);
                          setMenuTarget({ server, groupKey: group.key });
                        }}
                      >
                        <MoreVertOutlinedIcon fontSize="small" />
                      </IconButton>
                    }
                  />
                );
              })}
            </AppCard>
          </Stack>
          );
        })
      )}

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => setMenuAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem
          onClick={() => {
            if (!menuTarget) return;
            const { server, groupKey } = menuTarget;
            setMenuAnchor(null);
            dispatch(setProductEnv({ productKey: groupKey, env: server.environment }));
            navigate(`/products/group/${groupKey}`);
          }}
        >
          <ListItemIcon>
            <OpenInNewOutlinedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>Open environment</ListItemText>
        </MenuItem>
        {canManage && (
          <MenuItem
            onClick={() => {
              if (!menuTarget) return;
              const target = menuTarget.server;
              setMenuAnchor(null);
              void runAction(target, 'sync');
            }}
          >
            <ListItemIcon>
              <SyncOutlinedIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>Sync now</ListItemText>
          </MenuItem>
        )}
        {canManage && (
          <MenuItem
            onClick={() => {
              if (!menuTarget) return;
              const target = menuTarget.server;
              setMenuAnchor(null);
              void runAction(target, 'health-check');
            }}
          >
            <ListItemIcon>
              <FavoriteOutlinedIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>Health check</ListItemText>
          </MenuItem>
        )}
        {canCreate && (
          <MenuItem
            onClick={() => {
              if (!menuTarget) return;
              const target = menuTarget.server;
              setMenuAnchor(null);
              setEditServer(target);
              setFormOpen(true);
            }}
          >
            <ListItemIcon>
              <EditOutlinedIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>Edit server</ListItemText>
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            if (!menuTarget) return;
            const target = menuTarget.server;
            setMenuAnchor(null);
            navigate(`/products/${target.slug}`);
          }}
        >
          <ListItemIcon>
            <OpenInNewOutlinedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>Server details</ListItemText>
        </MenuItem>
      </Menu>

      {canCreate && (
        <FabButton
          icon={<AddOutlinedIcon />}
          ariaLabel="Add server"
          onClick={() => {
            setEditServer(null);
            setFormOpen(true);
          }}
        />
      )}

      <ServerFormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        server={editServer}
        onSaved={() => void load()}
      />
    </Stack>
  );
}
