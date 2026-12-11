/** Shared formatting for lease renewals (Approvals and Leasing pages). */
import { num } from '@/lib/utils';

export const pkr = (n: number | null | undefined) => (n || n === 0 ? `PKR ${num(n)}` : '—');

const atMidnight = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`);

export const day = (iso: string | null | undefined) =>
  iso ? atMidnight(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

export const daysLeft = (iso: string | null | undefined) =>
  iso ? Math.round((atMidnight(iso).getTime() - new Date().setHours(0, 0, 0, 0)) / 86400000) : null;

/** What happened to a message to the tenant, in words (WhatsApp 24-hour rule and templates). */
export function noticeText(status: string | null | undefined, mode: string | null | undefined): string {
  const s = (status || '').toUpperCase();
  if (s === 'SENT' || s === 'DELIVERED') return mode === 'template' ? 'The tenant was messaged (WhatsApp template).' : 'The tenant was messaged.';
  if (s === 'MOCKED') return 'Test mode: the tenant message was logged, not sent.';
  if (s === 'NO_TEMPLATE') return 'Not sent: the tenant hasn’t written in the last 24 hours and no WhatsApp template is set up. Please contact them.';
  if (s === 'BLOCKED') return 'Not sent: this number is not on the outbound allowlist.';
  return 'The tenant could not be messaged automatically. Please contact them.';
}
