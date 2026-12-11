/**
 * Leasing: lease renewals, live from FastAPI (P4-9).
 *   GET /api/v1/leasing/overview   leases ending within 90 days (or ended, still active),
 *                                  reminders sent, tenants' answers, manager decisions
 * Decisions themselves are made on the Approvals page.
 */
import { BellRing, CalendarClock, CheckCircle2, FileSignature, Inbox, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiGet } from '@/lib/api/client';
import { useApi } from '@/lib/api/useApi';
import { day, money, noticeText } from '@/lib/renewals';
import { ago, SectionError, Skeleton } from '@/components/live/states';
import { Badge, Page, PageHeader, Reveal, type Tone } from '@/components/ui';

type Expiring = {
  lease_id: string; tenant_id: string; tenant_name: string | null; property_address: string | null; unit_id: string | null;
  lease_end_date: string; days_left: number; monthly_rent: number | null; currency: string | null;
  last_reminder_at: string | null; last_reminder_status: string | null; last_reminder_type: string | null; last_reminder_mode: string | null;
  latest_intent: string | null; latest_intent_status: string | null; latest_intent_at: string | null; latest_intent_text: string | null;
  request_id: number | null; request_status: string | null; decided_at: string | null;
};
type Reminder = {
  reminder_id: number; lease_id: string; tenant_name: string | null; channel: string; recipient: string; reminder_type: string;
  status: string; sent_at: string; error_message: string | null; mode: string | null; template: string | null;
};
type Intent = {
  intent_id: number; lease_id: string; tenant_name: string | null; intent: string; renewal_status: string;
  tenant_response: string; created_at: string;
};
type Decision = {
  notification_id: number; notification_type: string; lease_id: string; tenant_name: string | null; status: string;
  created_at: string; updated_at: string; decision: string | null; manager_note: string | null; decided_by: string | null;
  decided_at: string | null; tenant_notice_status: string | null; tenant_notice_mode: string | null; alert_status: string | null;
};
type Overview = {
  expiring: Expiring[]; reminders: Reminder[]; intents: Intent[]; decisions: Decision[];
  counts: { expiring: number; reminders_sent_30d: number; awaiting_decision: number; approved: number; declined: number; window_days: number };
};

const intentLabel: Record<string, [string, Tone]> = {
  YES: ['Wants to renew', 'ok'], NO: ['Not renewing', 'bad'], NEGOTIATION: ['Wants to discuss terms', 'warn'], UNCLEAR: ['Unclear', 'neutral'],
};
const requestLabel: Record<string, [string, Tone]> = {
  PENDING: ['Awaiting your decision', 'warn'], INFO_REQUESTED: ['You asked for more info', 'info'],
  APPROVED: ['Approved', 'ok'], DECLINED: ['Declined', 'bad'],
};
const reminderTone = (s: string | null): Tone => {
  const v = (s || '').toUpperCase();
  return v === 'SENT' || v === 'DELIVERED' ? 'ok' : v === 'MOCKED' ? 'info' : v ? 'bad' : 'neutral';
};
const reminderText = (status: string | null, mode: string | null) => {
  const v = (status || '').toUpperCase();
  if (v === 'NO_TEMPLATE') return 'Not sent (no WhatsApp template)';
  if (v === 'MOCKED') return 'Logged (test mode)';
  if (v === 'SENT' || v === 'DELIVERED') return mode === 'template' ? 'Sent (template)' : 'Sent';
  return v ? v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ') : '—';
};
const windowName = (t: string | null) => (!t ? '' : t === 'LEASE_EXPIRED' ? 'lease ended' : t.replace('LEASE_EXPIRY_', '').replace('_DAYS', '-day').toLowerCase());
const daysTone = (d: number): Tone => (d <= 7 ? 'bad' : d <= 30 ? 'warn' : 'info');

export default function Leasing() {
  const data = useApi(() => apiGet<Overview>('/api/v1/leasing/overview'));
  const c = data.data?.counts;

  return (
    <Page>
      <Reveal>
        <PageHeader title="Leasing" subtitle="Lease renewals: who is coming up for renewal, the reminders the AI sent, what tenants answered, and your decisions." />
      </Reveal>

      {data.status === 'error' && <SectionError what="lease renewals" error={data.error} onRetry={data.reload} />}
      {data.status === 'loading' && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div>}

      {data.status === 'ok' && c && (
        <>
          <Reveal className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { icon: CalendarClock, label: `Leases ending in ${c.window_days} days`, value: c.expiring },
              { icon: BellRing, label: 'Reminders sent (30 days)', value: c.reminders_sent_30d },
              { icon: Inbox, label: 'Awaiting your decision', value: c.awaiting_decision, to: '/approvals' },
              { icon: FileSignature, label: 'Renewals approved / declined', value: `${c.approved} / ${c.declined}` },
            ].map((s) => {
              const tile = (
                <div className="card flex items-center gap-3 p-4">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-lime text-forest"><s.icon className="h-5 w-5" /></span>
                  <div><p className="text-label-sm text-muted">{s.label}</p><p className="font-display text-[24px] font-bold leading-tight num">{s.value}</p></div>
                </div>
              );
              return s.to ? <Link key={s.label} to={s.to} aria-label={`${s.label}: open Approvals`}>{tile}</Link> : <div key={s.label}>{tile}</div>;
            })}
          </Reveal>

          <Reveal className="card overflow-hidden">
            <div className="border-b border-line p-4">
              <h2 className="text-headline-md">Coming up for renewal</h2>
              <p className="text-body-sm text-muted">Active leases that end within {c.window_days} days, or have already ended.</p>
            </div>
            {data.data.expiring.length === 0 ? (
              <p className="p-4 text-body-sm text-muted">No leases end in the next {c.window_days} days.</p>
            ) : (
              <div className="scroll-x">
                <table className="w-full min-w-[900px] text-left" data-testid="expiring-leases">
                  <thead className="bg-sunken text-label-md text-muted">
                    <tr><th className="px-4 py-3">Tenant</th><th className="px-4 py-3">Lease ends</th><th className="px-4 py-3">Rent</th><th className="px-4 py-3">Last reminder</th><th className="px-4 py-3">Tenant’s answer</th><th className="px-4 py-3">Decision</th></tr>
                  </thead>
                  <tbody className="divide-y divide-line text-body-sm">
                    {data.data.expiring.map((e) => {
                      const ans = e.latest_intent ? intentLabel[e.latest_intent] : null;
                      const early = e.latest_intent_status === 'EARLY_INTEREST';
                      const req = e.request_status ? requestLabel[e.request_status] : null;
                      return (
                        <tr key={e.lease_id}>
                          <td className="px-4 py-3"><p className="text-label-md">{e.tenant_name ?? e.tenant_id}</p><p className="text-label-sm text-muted">{[e.property_address, e.unit_id, e.lease_id].filter(Boolean).join(' · ')}</p></td>
                          <td className="px-4 py-3 num">{day(e.lease_end_date)} <Badge tone={daysTone(e.days_left)}>{e.days_left < 0 ? `ended ${-e.days_left} days ago` : e.days_left === 0 ? 'today' : `${e.days_left} days`}</Badge></td>
                          <td className="px-4 py-3 num">{money(e.monthly_rent, e.currency)}</td>
                          <td className="px-4 py-3">{e.last_reminder_at ? <><Badge tone={reminderTone(e.last_reminder_status)} dot>{reminderText(e.last_reminder_status, e.last_reminder_mode)}</Badge><p className="mt-1 text-label-sm text-muted">{windowName(e.last_reminder_type)} · {ago(e.last_reminder_at)}</p></> : <span className="text-muted">None yet</span>}</td>
                          <td className="px-4 py-3">{ans ? <><Badge tone={ans[1]} dot>{early ? 'Interested (early)' : ans[0]}</Badge>{e.latest_intent_text && <p className="mt-1 max-w-[220px] truncate text-label-sm text-muted" title={e.latest_intent_text}>“{e.latest_intent_text}”</p>}</> : <span className="text-muted">No answer yet</span>}</td>
                          <td className="px-4 py-3">{req ? (e.request_status === 'PENDING' || e.request_status === 'INFO_REQUESTED'
                            ? <Link to="/approvals" className="underline-offset-2 hover:underline"><Badge tone={req[1]} dot>{req[0]}</Badge></Link>
                            : <Badge tone={req[1]} dot>{req[0]}</Badge>) : <span className="text-muted">—</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Reveal>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <Reveal className="card p-5">
              <h2 className="text-headline-md">Reminders sent</h2>
              {data.data.reminders.length === 0 ? <p className="mt-3 text-body-sm text-muted">No renewal reminders yet.</p> : (
                <ul className="mt-3 flex flex-col gap-2.5" data-testid="reminders">
                  {data.data.reminders.slice(0, 12).map((r) => (
                    <li key={r.reminder_id} className="rounded-md border border-line bg-sunken p-3">
                      <div className="flex items-center justify-between gap-2"><span className="text-label-md">{r.tenant_name ?? r.lease_id}</span><Badge tone={reminderTone(r.status)} dot>{reminderText(r.status, r.mode)}</Badge></div>
                      <p className="mt-1 text-label-sm text-muted">{windowName(r.reminder_type)} reminder · {r.channel} · {ago(r.sent_at)}</p>
                      {r.error_message && <p className="mt-1 text-label-sm text-bad">{r.error_message}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </Reveal>

            <Reveal className="card p-5">
              <h2 className="text-headline-md">Tenant answers</h2>
              {data.data.intents.length === 0 ? <p className="mt-3 text-body-sm text-muted">No tenant has answered about renewal yet.</p> : (
                <ul className="mt-3 flex flex-col gap-2.5" data-testid="intents">
                  {data.data.intents.slice(0, 12).map((i) => {
                    const l = intentLabel[i.intent] ?? [i.intent, 'neutral' as Tone];
                    return (
                      <li key={i.intent_id} className="rounded-md border border-line bg-sunken p-3">
                        <div className="flex items-center justify-between gap-2"><span className="text-label-md">{i.tenant_name ?? i.lease_id}</span><Badge tone={l[1]} dot>{i.renewal_status === 'EARLY_INTEREST' ? 'Interested (early)' : l[0]}</Badge></div>
                        <p className="mt-1 text-body-sm">“{i.tenant_response}”</p>
                        <p className="mt-1 text-label-sm text-muted">{i.lease_id} · {ago(i.created_at)}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Reveal>

            <Reveal className="card p-5">
              <h2 className="text-headline-md">Manager decisions</h2>
              {data.data.decisions.length === 0 ? <p className="mt-3 text-body-sm text-muted">No renewal requests yet.</p> : (
                <ul className="mt-3 flex flex-col gap-2.5" data-testid="decisions">
                  {data.data.decisions.slice(0, 12).map((d) => {
                    const l = requestLabel[d.status] ?? [d.status, 'neutral' as Tone];
                    const decided = d.status === 'APPROVED' || d.status === 'DECLINED' || d.status === 'INFO_REQUESTED';
                    return (
                      <li key={d.notification_id} className="rounded-md border border-line bg-sunken p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-label-md">{d.status === 'APPROVED' ? <CheckCircle2 className="h-4 w-4 text-ok" /> : d.status === 'DECLINED' ? <XCircle className="h-4 w-4 text-bad" /> : null}{d.tenant_name ?? d.lease_id}</span>
                          <Badge tone={l[1]} dot>{l[0]}</Badge>
                        </div>
                        <p className="mt-1 text-label-sm text-muted">Request #{d.notification_id} · {d.notification_type === 'RENEWAL_NEGOTIATION' ? 'terms' : 'renewal'} · {ago(d.decided_at || d.updated_at)}</p>
                        {d.manager_note && <p className="mt-1 text-body-sm">Note: {d.manager_note}</p>}
                        {decided && <p className="mt-1 text-label-sm text-muted">{noticeText(d.tenant_notice_status, d.tenant_notice_mode)}</p>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Reveal>
          </div>
        </>
      )}
    </Page>
  );
}
