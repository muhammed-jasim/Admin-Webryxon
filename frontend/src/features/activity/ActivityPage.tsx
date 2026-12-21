import { useCallback, useEffect, useMemo, useState } from 'react';
import { Divider, IconButton, Stack, Typography } from '@mui/material';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import { useNavigate } from 'react-router-dom';
import api, { extractErrorMessage } from '../../services/api';
import { useTopBar } from '../../components/layout/TopBarContext';
import { AppCard, BottomSheet, EnvTag, ListRow, SegmentedControl, StatusBadge } from '../../components/ui';
import { EmptyStateView, ErrorStateView, LoadingView } from '../../components/common/StateViews';
import { formatDate, formatDateTime, formatRelative, prettyStatus } from '../../utils/format';
import { getShortEnvLabel } from '../../utils/products';
import type { DashboardStats, Paginated, Product } from '../../types/api';

type ActivityEntry = DashboardStats['recent_activity'][number];

/**
 * Activity screen:
 * - Recent admin actions + expiring alerts in a calm, scannable list.
 * - Tap any item to view full details in a BottomSheet.
 */
export default function ActivityPage() {
  const navigate = useNavigate();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'activity' | 'expiring'>('activity');
  const [selectedEntry, setSelectedEntry] = useState<ActivityEntry | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsRes, productsRes] = await Promise.all([
        api.get<DashboardStats>('/dashboard/stats/'),
        api.get<Paginated<Product>>('/products/', { params: { page_size: 100 } }),
      ]);
      setStats(statsRes.data);
      setProducts(productsRes.data.results ?? []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load activity.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const topRightAction = useMemo(
    () => (
      <IconButton aria-label="Refresh activity" onClick={() => void load()} disabled={loading}>
        <RefreshOutlinedIcon />
      </IconButton>
    ),
    [load, loading]
  );

  useTopBar({
    title: 'Activity',
    rightAction: topRightAction,
  });

  const serverBySlug = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.slug, p);
    return map;
  }, [products]);

  if (loading && !stats) return <LoadingView rows={4} />;
  if (error && !stats) return <ErrorStateView message={error} onRetry={() => void load()} />;
  if (!stats) return null;

  const activity = stats.recent_activity ?? [];
  const expiring = stats.plans_expiring_soon ?? [];

  return (
    <Stack spacing={2.5}>
      <SegmentedControl
        ariaLabel="Activity view"
        fullWidth
        value={tab}
        onChange={(v) => setTab(v as 'activity' | 'expiring')}
        options={[
          { value: 'activity', label: 'Recent actions', count: activity.length },
          { value: 'expiring', label: 'Expiring soon', count: expiring.length },
        ]}
      />

      {tab === 'activity' ? (
        activity.length === 0 ? (
          <EmptyStateView title="No activity yet" description="Admin actions across products will appear here." />
        ) : (
          <AppCard padding={0}>
            {activity.map((entry, idx) => {
              const srv = entry.product_slug ? serverBySlug.get(entry.product_slug) : undefined;
              return (
                <ListRow
                  key={entry.id}
                  title={prettyStatus(entry.action.replace(/\./g, ' '))}
                  subtitle={`${entry.actor_email || 'System'} · ${formatRelative(entry.created_at)}`}
                  tag={
                    srv ? (
                      <EnvTag
                        label={getShortEnvLabel(srv.environment, srv.base_url)}
                        environment={srv.environment}
                      />
                    ) : entry.product_slug ? (
                      <EnvTag label={entry.product_slug} />
                    ) : undefined
                  }
                  showChevron
                  divider={idx < activity.length - 1}
                  onClick={() => setSelectedEntry(entry)}
                />
              );
            })}
          </AppCard>
        )
      ) : expiring.length === 0 ? (
        <EmptyStateView
          title="Nothing expiring soon"
          description="Trials and renewals due within 14 days appear here."
        />
      ) : (
        <AppCard padding={0}>
          {expiring.map((row, idx) => {
            const srv = row.product_slug ? serverBySlug.get(row.product_slug) : undefined;
            return (
              <ListRow
                key={`${row.tenant_id}-${idx}`}
                title={row.tenant_name}
                subtitle={`${row.plan_code || 'No plan'} · ${
                  row.renewal_date
                    ? `Renews ${formatDate(row.renewal_date)}`
                    : `Trial ends ${formatDate(row.trial_end)}`
                }`}
                tag={
                  srv ? (
                    <EnvTag
                      label={getShortEnvLabel(srv.environment, srv.base_url)}
                      environment={srv.environment}
                    />
                  ) : undefined
                }
                badge={<StatusBadge status={row.status} />}
                showChevron
                divider={idx < expiring.length - 1}
                onClick={() => navigate(`/users/${row.tenant_id}`)}
              />
            );
          })}
        </AppCard>
      )}

      <BottomSheet
        open={Boolean(selectedEntry)}
        onClose={() => setSelectedEntry(null)}
        title={selectedEntry ? prettyStatus(selectedEntry.action.replace(/\./g, ' ')) : 'Event'}
        subtitle={selectedEntry ? formatDateTime(selectedEntry.created_at) : undefined}
      >
        {selectedEntry && (
          <Stack spacing={1.5}>
            <DetailPair label="Actor" value={selectedEntry.actor_email || 'System'} />
            <DetailPair label="Action" value={selectedEntry.action} mono />
            <DetailPair label="Target type" value={selectedEntry.target_type || '—'} />
            <DetailPair label="Target ID" value={selectedEntry.target_id || '—'} mono />
            <DetailPair label="Server" value={selectedEntry.product_slug || 'Global'} mono />
            <DetailPair label="Time" value={formatDateTime(selectedEntry.created_at)} />
            <ActivityDiff before={selectedEntry.before} after={selectedEntry.after} />
          </Stack>
        )}
      </BottomSheet>
    </Stack>
  );
}

/** Friendly old → new diff for plan/expiry changes (who is shown above). */
function ActivityDiff({
  before,
  after,
}: {
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}) {
  const fmtDateVal = (v: unknown) => (v ? formatDate(String(v)) : '—');
  const rows: Array<{ label: string; value: string }> = [];
  const oldPlan = before?.plan_name || before?.plan_code || '';
  const newPlan = after?.plan_name || after?.plan_code || '';
  if ((oldPlan || newPlan) && String(oldPlan) !== String(newPlan)) {
    rows.push({ label: 'Plan', value: `${oldPlan || '—'} → ${newPlan || '—'}` });
  }
  if ((before?.renewal_date || '') !== (after?.renewal_date || '')) {
    rows.push({ label: 'Expiry', value: `${fmtDateVal(before?.renewal_date)} → ${fmtDateVal(after?.renewal_date)}` });
  }
  if ((before?.trial_end || '') !== (after?.trial_end || '')) {
    rows.push({ label: 'Trial ends', value: `${fmtDateVal(before?.trial_end)} → ${fmtDateVal(after?.trial_end)}` });
  }
  if ((before?.status || '') !== (after?.status || '')) {
    rows.push({ label: 'Status', value: `${prettyStatus(String(before?.status || ''))} → ${prettyStatus(String(after?.status || ''))}` });
  }
  if ((before?.name || '') !== (after?.name || '')) {
    rows.push({ label: 'Company', value: `${String(before?.name || '—')} → ${String(after?.name || '—')}` });
  }
  if (!rows.length) return null;
  return (
    <Stack spacing={1}>
      <Divider />
      {rows.map((row) => (
        <DetailPair key={row.label} label={row.label} value={row.value} />
      ))}
    </Stack>
  );
}

function DetailPair({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <Stack direction="row" justifyContent="space-between" spacing={2}>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography
        variant="body2"
        fontWeight={500}
        sx={{
          textAlign: 'right',
          overflowWrap: 'anywhere',
          fontFamily: mono ? 'monospace' : undefined,
        }}
      >
        {value}
      </Typography>
    </Stack>
  );
}
