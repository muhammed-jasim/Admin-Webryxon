import type { Subscription } from '../types/api';

export type ExpiryKind = 'active' | 'expiring' | 'expired';

/** Effective expiry date (ISO date/datetime string) for a subscription. */
export function expiryDateOf(sub: Subscription | null | undefined): string | null {
  if (!sub) return null;
  return sub.expiry_date || sub.renewal_date || sub.trial_end || null;
}

/**
 * Expiry status for badges/filters. Prefers the server-computed
 * `expiry_status` (renewal_date, else trial_end; <=7 days = expiring);
 * falls back to computing from dates for older payloads.
 */
export function getExpiryKind(sub: Subscription | null | undefined): ExpiryKind {
  if (!sub) return 'active';
  if (sub.expiry_status) return sub.expiry_status;
  if (sub.status === 'trial_expired' || sub.status === 'expired') return 'expired';
  const raw = expiryDateOf(sub);
  if (!raw) return 'active';
  const expiry = new Date(raw.length <= 10 ? `${raw}T23:59:59` : raw);
  const now = new Date();
  if (expiry.getTime() < now.getTime() && (sub.renewal_date || sub.status === 'trial')) return 'expired';
  const days = Math.ceil((expiry.getTime() - now.getTime()) / 86400000);
  return days >= 0 && days <= 7 ? 'expiring' : 'active';
}

/** Today as a local YYYY-MM-DD string (for native date inputs). */
export function todayISO(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Add days to a YYYY-MM-DD date string. */
export function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  date.setDate(date.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Add calendar months to a YYYY-MM-DD date string. */
export function addMonthsISO(baseISO: string, months: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1 + months, d || 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
