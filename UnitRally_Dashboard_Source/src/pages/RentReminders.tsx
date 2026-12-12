/**
 * Rent: live from FastAPI (P5-9).
 *   GET  /api/v1/rent/overview                       who owes what, claims, reminders, escalations, rules
 *   POST /api/v1/rent/payments/{id}/decision         confirm | reject a tenant's "I paid"
 *   POST /api/v1/rent/charges/{id}/mark-paid         record a payment
 *   POST /api/v1/rent/charges/{id}/hold              pause / resume reminders
 *   PUT  /api/v1/rent/settings/{company_id}          reminder rules (admin)
 * Reminders are sent by the daily rent scan, never from this page.
 */
import { AlertTriangle, BellRing, CheckCircle2, HandCoins, Pause, Play, Plus, Receipt, Save, Trash2, Users, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { apiGet, apiPost, apiPut } from '@/lib/api/client';
import { useApi } from '@/lib/api/useApi';
import { money } from '@/lib/money';
import { day } from '@/lib/renewals';
import { cn } from '@/lib/utils';
import { ago, SectionError, Skeleton } from '@/components/live/states';
import { Badge, Page, PageHeader, Reveal, type Tone } from '@/components/ui';

type Owing = {
  charge_id: number; lease_id: string; tenant_id: string; tenant_name: string | null; property_address: string | null; unit_id: string | null;
  due_date: string; days_overdue: number; amount: number; amount_paid: number; balance: number; currency: string; status: string;
  on_hold: boolean; hold_reason: string | null; tenant_hold: boolean; claim_pending: boolean;
  pre_due_reminder_at: string | null; due_reminder_at: string | null; last_followup_at: string | null; followup_count: number;
  escalation_id: number | null; escalation_status: string | null; next_step: { action: string; text: string };
};
type Claim = {
  payment_id: number; charge_id: number | null; lease_id: string; tenant_name: string | null; amount: number | null; currency: string | null;
  method: string | null; reference: string | null; paid_on: string | null; claim_text: string | null; channel: string | null;
  created_at: string; messages: number; due_date: string | null; charge_balance: number | null; property_address: string | null;
};
type Reminder = {
  reminder_id: number; lease_id: string; tenant_name: string | null; kind: string; channel: string | null; status: string; mode: string | null;
  error_message: string | null; sent_at: string; due_date: string | null; currency: string | null; amount: number | null;
};
type Escalation = { escalation_id: number; lease_id: string | null; tenant_name: string | null; description: string | null; status: string; created_at: string };
type Decision = {
  payment_id: number; lease_id: string; tenant_name: string | null; amount: number | null; currency: string | null; status: string;
  source: string; decided_by: string | null; decided_at: string | null; decision_note: string | null;
};
type Rules = {
  reminder_days_before: number; remind_on_due_date: boolean; grace_period_days: number; followup_every_days: number;
  max_followups: number; escalate_after_days: number; due_day: number | null; ledger_start_date: string | null;
};
type Company = { company_id: string; name: string; currency: string; timezone: string; rules: Rules; payment_methods: { method: string; details?: string | null }[] };
type Overview = {
  owing: Owing[]; claims: Claim[]; reminders: Reminder[]; escalations: Escalation[]; decisions: Decision[]; companies: Company[];
  /** true for admins: rules and payment-method editors (PUT /api/v1/rent/settings is admin-only) */
  can_edit_settings?: boolean;
  counts: { tenants_owing: number; overdue: number; outstanding_by_currency: Record<string, number>; reminders_sent_30d: number;
    reminders_not_sent_30d: number; claims_pending: number; escalations_open: number; on_hold: number };
};

const KIND: Record<string, string> = { PRE_DUE: 'Before due date', DUE: 'Due date', FOLLOWUP: 'Overdue follow-up' };
const reminderTone = (s: string): Tone => (s === 'SENT' ? 'ok' : s === 'MOCKED' ? 'info' : 'bad');
const reminderText = (s: string, mode: string | null) =>
  s === 'SENT' ? (mode === 'template' ? 'Sent (template)' : 'Sent') : s === 'NO_TEMPLATE' ? 'Not sent (no WhatsApp template)'
    : s === 'NO_CONTACT' ? 'Not sent (no contact)' : s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ');
const overdueTone = (d: number): Tone => (d > 5 ? 'bad' : d > 0 ? 'warn' : 'info');
const overdueText = (d: number) => (d > 0 ? `${d} day${d === 1 ? '' : 's'} overdue` : d === 0 ? 'due today' : `due in ${-d} day${d === -1 ? '' : 's'}`);
const noticeText = (s?: string) => (s === 'SENT' ? 'Tenant told.' : s === 'NO_TEMPLATE' ? 'Tenant not told: no WhatsApp template yet.' : s ? `Tenant not told (${s.toLowerCase()}).` : '');
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function ClaimCard({ c, onDone }: { c: Claim; onDone: () => void }) {
  const [amount, setAmount] = useState(c.amount ?? c.charge_balance ?? 0);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'confirm' | 'reject' | null>(null);
  async function decide(decision: 'confirm' | 'reject') {
    if (decision === 'reject' && !note.trim()) { toast.error('Write a short reason for the tenant.'); return; }
    setBusy(decision);
    try {
      const r = await apiPost<{ tenant_notice: { status: string } }>(`/api/v1/rent/payments/${c.payment_id}/decision`,
        { decision, note: note.trim() || undefined, amount: decision === 'confirm' ? amount : undefined });
      toast.success(`${decision === 'confirm' ? 'Payment confirmed' : 'Claim rejected'}. ${noticeText(r.tenant_notice?.status)}`);
      onDone();
    } catch (e) { toast.error(`Couldn’t save. ${errText(e)}`); } finally { setBusy(null); }
  }
  return (
    <li className="flex flex-col gap-2 rounded-md border border-line bg-card p-4" data-testid="claim">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-label-md">{c.tenant_name ?? c.lease_id}</span>
        <Badge tone="warn" dot>Says paid {c.amount !== null ? money(c.amount, c.currency) : '(no amount given)'}</Badge>
      </div>
      <p className="text-label-sm text-muted">{[c.property_address, c.method && `by ${c.method}`, c.reference && `ref ${c.reference}`, c.paid_on && `paid ${day(c.paid_on)}`].filter(Boolean).join(' · ')}</p>
      {c.claim_text && <p className="text-body-sm">“{c.claim_text}”{c.messages > 1 && <span className="text-muted"> (+{c.messages - 1} more)</span>}</p>}
      <p className="text-label-sm text-muted">{c.due_date ? `For rent due ${day(c.due_date)} · balance ${money(c.charge_balance, c.currency)}` : 'No open rent charge'} · {c.channel} · {ago(c.created_at)}</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-label-sm text-muted" htmlFor={`amt-${c.payment_id}`}>Received ({c.currency})</label>
        <input id={`amt-${c.payment_id}`} type="number" min={0} step="any" className="input w-32" value={amount} onChange={(e) => setAmount(Number(e.target.value))} disabled={!!busy} />
        <input aria-label="Note for the tenant" className="input min-w-[180px] flex-1" placeholder="Note for the tenant (required to reject)" value={note} onChange={(e) => setNote(e.target.value)} disabled={!!busy} />
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn-primary flex-1" disabled={!!busy || !(amount > 0)} onClick={() => void decide('confirm')}><CheckCircle2 className="h-4 w-4" />{busy === 'confirm' ? 'Saving…' : 'Confirm payment'}</button>
        <button type="button" className="btn-ghost flex-1" disabled={!!busy} onClick={() => void decide('reject')}><XCircle className="h-4 w-4" />{busy === 'reject' ? 'Saving…' : 'Reject'}</button>
      </div>
    </li>
  );
}

function OwingRow({ o, onDone }: { o: Owing; onDone: () => void }) {
  const [open, setOpen] = useState<null | 'paid' | 'hold'>(null);
  const [amount, setAmount] = useState(o.balance);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  async function markPaid() {
    setBusy(true);
    try {
      const r = await apiPost<{ tenant_notice: { status: string } }>(`/api/v1/rent/charges/${o.charge_id}/mark-paid`, { amount, note: text.trim() || undefined });
      toast.success(`Payment of ${money(amount, o.currency)} recorded. ${noticeText(r.tenant_notice?.status)}`);
      onDone();
    } catch (e) { toast.error(`Couldn’t save. ${errText(e)}`); } finally { setBusy(false); }
  }
  async function hold(on: boolean) {
    if (on && !text.trim()) { toast.error('Write why reminders are paused.'); return; }
    setBusy(true);
    try {
      await apiPost(`/api/v1/rent/charges/${o.charge_id}/hold`, { on_hold: on, reason: on ? text.trim() : undefined });
      toast.success(on ? 'Reminders paused for this rent.' : 'Reminders resumed.');
      onDone();
    } catch (e) { toast.error(`Couldn’t save. ${errText(e)}`); } finally { setBusy(false); }
  }
  const steps = [o.pre_due_reminder_at && 'before', o.due_reminder_at && 'due date', o.followup_count > 0 && `${o.followup_count} follow-up${o.followup_count > 1 ? 's' : ''}`].filter(Boolean);
  return (
    <>
      <tr data-testid="owing-row">
        <td className="px-4 py-3"><p className="text-label-md">{o.tenant_name ?? o.tenant_id}</p><p className="text-label-sm text-muted">{[o.property_address, o.unit_id, o.lease_id].filter(Boolean).join(' · ')}</p></td>
        <td className="px-4 py-3 num">{day(o.due_date)} <Badge tone={overdueTone(o.days_overdue)}>{overdueText(o.days_overdue)}</Badge></td>
        <td className="px-4 py-3 num"><p className="text-label-md">{money(o.balance, o.currency)}</p>{o.amount_paid > 0 && <p className="text-label-sm text-muted">of {money(o.amount, o.currency)}</p>}</td>
        <td className="px-4 py-3 text-label-sm">{steps.length ? steps.join(' · ') : <span className="text-muted">None yet</span>}</td>
        <td className="px-4 py-3">
          <div className="flex flex-wrap gap-1">
            {o.claim_pending && <Badge tone="warn" dot>Says paid</Badge>}
            {(o.on_hold || o.tenant_hold) && <Badge tone="info" dot>{o.tenant_hold && !o.on_hold ? 'Tenant on hold' : 'On hold'}</Badge>}
            {o.escalation_id && <Link to="/approvals"><Badge tone="bad" dot>Escalated #{o.escalation_id}</Badge></Link>}
          </div>
          <p className="mt-1 text-label-sm text-muted">{o.on_hold && o.hold_reason ? `Hold: ${o.hold_reason}` : o.next_step.text}</p>
        </td>
        <td className="px-4 py-3 text-right whitespace-nowrap">
          <button type="button" className="btn-ghost min-h-[32px] px-3" onClick={() => { setOpen(open === 'paid' ? null : 'paid'); setText(''); }}><Receipt className="h-3.5 w-3.5" />Mark paid</button>
          {o.on_hold
            ? <button type="button" className="btn-quiet min-h-[32px] px-3" disabled={busy} onClick={() => void hold(false)}><Play className="h-3.5 w-3.5" />Resume</button>
            : <button type="button" className="btn-quiet min-h-[32px] px-3" onClick={() => { setOpen(open === 'hold' ? null : 'hold'); setText(''); }}><Pause className="h-3.5 w-3.5" />Hold</button>}
        </td>
      </tr>
      {open && (
        <tr className="bg-sunken"><td colSpan={6} className="px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {open === 'paid' && <>
              <label className="text-label-sm text-muted" htmlFor={`pay-${o.charge_id}`}>Amount received ({o.currency})</label>
              <input id={`pay-${o.charge_id}`} type="number" min={0} step="any" className="input w-32" value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
            </>}
            <input aria-label={open === 'paid' ? 'Note' : 'Reason for the hold'} className="input min-w-[220px] flex-1" value={text} onChange={(e) => setText(e.target.value)}
              placeholder={open === 'paid' ? 'Note (optional, e.g. cash received at the office)' : 'Why are reminders paused? (e.g. payment plan agreed)'} />
            <button type="button" className="btn-primary" disabled={busy || (open === 'paid' && !(amount > 0))} onClick={() => void (open === 'paid' ? markPaid() : hold(true))}>
              {busy ? 'Saving…' : open === 'paid' ? 'Record payment and tell tenant' : 'Pause reminders'}
            </button>
          </div>
        </td></tr>
      )}
    </>
  );
}

const RULE_FIELDS: { key: keyof Rules; label: string; unit: string; min: number; max: number }[] = [
  { key: 'reminder_days_before', label: 'Reminder before the due date', unit: 'days before', min: 0, max: 30 },
  { key: 'grace_period_days', label: 'Grace period', unit: 'days', min: 0, max: 30 },
  { key: 'followup_every_days', label: 'Follow up while overdue, every', unit: 'days', min: 1, max: 30 },
  { key: 'max_followups', label: 'Most follow-ups', unit: 'messages', min: 0, max: 20 },
  { key: 'escalate_after_days', label: 'Escalate to staff after', unit: 'days overdue', min: 1, max: 90 },
];

type Method = { method: string; details?: string | null };

function PaymentMethods({ co, canEdit, onSaved }: { co: Company; canEdit: boolean; onSaved: () => void }) {
  const [rows, setRows] = useState<Method[]>(co.payment_methods);
  const [busy, setBusy] = useState(false);
  useEffect(() => setRows(co.payment_methods), [co.payment_methods]);
  const clean = rows.map((m) => ({ method: m.method.trim(), details: (m.details ?? '').trim() || null }));
  const changed = JSON.stringify(clean) !== JSON.stringify(co.payment_methods.map((m) => ({ method: m.method, details: m.details ?? null })));
  const names = clean.map((m) => m.method.toLowerCase());
  const problem = clean.some((m) => !m.method) ? 'Every row needs a method name.'
    : new Set(names).size !== names.length ? 'Each method can be listed only once.' : null;
  async function save() {
    setBusy(true);
    try {
      await apiPut(`/api/v1/rent/settings/${co.company_id}`, { payment_methods: clean });
      toast.success(`Payment methods saved for ${co.name}.`);
      onSaved();
    } catch (e) { toast.error(`Couldn’t save the payment methods. ${errText(e)}`); } finally { setBusy(false); }
  }
  const list = co.payment_methods.length
    ? co.payment_methods.map((m) => (m.details ? `${m.method} (${m.details})` : m.method)).join(', ')
    : 'none on file. The AI tells tenants the team will share them.';
  if (!canEdit) return <p className="text-label-sm text-muted" data-testid="methods-readonly">Payment methods told to tenants: {list}</p>;
  return (
    <div className="mt-2 flex flex-col gap-2 border-t border-line pt-3" data-testid="methods">
      <h3 className="text-label-md">Payment methods told to tenants</h3>
      <p className="text-label-sm text-muted">The AI lists these when a tenant asks how much they owe, and in reminders sent as free text.</p>
      {rows.length === 0 && <p className="text-label-sm text-muted">None yet. Tenants are told the team will share payment details.</p>}
      {rows.map((m, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2" data-testid="method-row">
          <input aria-label={`Method ${i + 1}`} className="input h-9 w-full sm:w-56" maxLength={60} placeholder="e.g. Bank transfer" value={m.method}
            onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, method: e.target.value } : x)))} />
          <input aria-label={`Details ${i + 1}`} className="input h-9 min-w-[160px] flex-1" maxLength={300} placeholder="Account, number or link (optional)" value={m.details ?? ''}
            onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, details: e.target.value } : x)))} />
          <button type="button" className="btn-quiet h-9 min-h-0 px-2" aria-label={`Remove method ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
        </div>
      ))}
      {problem && changed && <p className="text-label-sm text-bad">{problem}</p>}
      <div className="flex gap-2">
        <button type="button" className="btn-ghost" disabled={rows.length >= 10} onClick={() => setRows([...rows, { method: '', details: '' }])}><Plus className="h-4 w-4" />Add method</button>
        <button type="button" className="btn-primary" disabled={!changed || !!problem || busy} onClick={() => void save()}><Save className="h-4 w-4" />{busy ? 'Saving…' : 'Save payment methods'}</button>
      </div>
    </div>
  );
}

function RulesCard({ co, canEdit, onSaved }: { co: Company; canEdit: boolean; onSaved: () => void }) {
  const [r, setR] = useState<Rules>(co.rules);
  const [busy, setBusy] = useState(false);
  useEffect(() => setR(co.rules), [co.rules]);
  const changed = JSON.stringify(r) !== JSON.stringify(co.rules);
  async function save() {
    setBusy(true);
    try {
      const { ledger_start_date: _l, due_day: _d, ...edits } = r;
      await apiPut(`/api/v1/rent/settings/${co.company_id}`, { rules: edits });
      toast.success('Reminder rules saved.');
      onSaved();
    } catch (e) { toast.error(`Couldn’t save the rules. ${errText(e)}`); } finally { setBusy(false); }
  }
  return (
    <Reveal className="card p-5"><div className="flex flex-col gap-2" data-testid="rules" data-company={co.company_id}>
      <h2 className="text-headline-md">{co.name}</h2>
      <p className="text-body-sm text-muted">{co.currency} · {co.timezone}. Reminder rules the daily scan follows{canEdit ? '' : ' (only admins can change them)'}.</p>
      {RULE_FIELDS.map((f) => (
        <label key={f.key} className="flex items-center justify-between gap-3 rounded-md border border-line bg-card px-3 py-2 text-body-sm">
          <span>{f.label}</span>
          <span className="flex items-center gap-1.5">
            <input type="number" className="input h-8 w-16 text-center" min={f.min} max={f.max} value={r[f.key] as number} disabled={!canEdit}
              onChange={(e) => setR({ ...r, [f.key]: Math.max(f.min, Math.min(f.max, Math.round(Number(e.target.value)))) })} />
            <span className="w-20 text-label-sm text-muted">{f.unit}</span>
          </span>
        </label>
      ))}
      <label className="flex items-center justify-between gap-3 rounded-md border border-line bg-card px-3 py-2 text-body-sm">
        <span>Reminder on the due date</span>
        <input type="checkbox" checked={r.remind_on_due_date} disabled={!canEdit} onChange={(e) => setR({ ...r, remind_on_due_date: e.target.checked })} />
      </label>
      {canEdit && <button type="button" className="btn-primary self-start" disabled={!changed || busy} onClick={() => void save()}><Save className="h-4 w-4" />{busy ? 'Saving…' : 'Save rules'}</button>}
      <PaymentMethods co={co} canEdit={canEdit} onSaved={onSaved} />
    </div></Reveal>
  );
}

export default function RentReminders() {
  const data = useApi(() => apiGet<Overview>('/api/v1/rent/overview'));
  const d = data.data;
  const c = d?.counts;
  const outstanding = c ? Object.entries(c.outstanding_by_currency) : [];

  return (
    <Page>
      <Reveal>
        <PageHeader title="Rent reminders" subtitle="Who owes rent, the reminders the AI sent, payments tenants say they made, and escalations. Reminders go out with the daily rent scan." />
      </Reveal>

      {data.status === 'error' && <SectionError what="rent" error={data.error} onRetry={data.reload} />}
      {data.status === 'loading' && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div>}

      {data.status === 'ok' && d && c && (
        <>
          <Reveal className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { icon: Users, label: 'Tenants owing', value: String(c.tenants_owing), note: outstanding.length ? outstanding.map(([cur, v]) => money(v, cur)).join(' · ') : 'Nothing outstanding' },
              { icon: HandCoins, label: 'Payments to confirm', value: String(c.claims_pending), note: 'Tenants who said “I paid”' },
              { icon: BellRing, label: 'Reminders sent (30 days)', value: String(c.reminders_sent_30d), note: c.reminders_not_sent_30d ? `${c.reminders_not_sent_30d} could not be sent` : 'All delivered to the channel' },
              { icon: AlertTriangle, label: 'Open rent escalations', value: String(c.escalations_open), note: `${c.overdue} overdue · ${c.on_hold} on hold`, to: '/approvals' },
            ].map((s) => {
              const tile = (
                <div className="card flex items-center gap-3 p-4">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-lime text-forest"><s.icon className="h-5 w-5" /></span>
                  <div className="min-w-0"><p className="text-label-sm text-muted">{s.label}</p><p className="font-display text-[24px] font-bold leading-tight num">{s.value}</p><p className="truncate text-label-sm text-muted">{s.note}</p></div>
                </div>
              );
              return s.to ? <Link key={s.label} to={s.to} aria-label={`${s.label}: open Approvals`}>{tile}</Link> : <div key={s.label}>{tile}</div>;
            })}
          </Reveal>

          {d.claims.length > 0 && (
            <Reveal className="card p-5">
              <h2 className="text-headline-md">Payments to confirm</h2>
              <p className="text-body-sm text-muted">Tenants said they paid. The AI told them staff will confirm; reminders are paused until you decide.</p>
              <ul className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2" data-testid="claims">
                {d.claims.map((cl) => <ClaimCard key={cl.payment_id} c={cl} onDone={data.reload} />)}
              </ul>
            </Reveal>
          )}

          <Reveal className="card overflow-hidden">
              <div className="border-b border-line p-4">
                <h2 className="text-headline-md">Who owes what</h2>
                <p className="text-body-sm text-muted">Unpaid rent, oldest first, in each property’s currency.</p>
              </div>
              {d.owing.length === 0 ? <p className="p-4 text-body-sm text-muted">No unpaid rent.</p> : (
                <div className="scroll-x">
                  <table className="w-full min-w-[900px] text-left" data-testid="owing">
                    <thead className="bg-sunken text-label-md text-muted">
                      <tr><th className="px-4 py-3">Tenant</th><th className="px-4 py-3">Due</th><th className="px-4 py-3">Balance</th><th className="px-4 py-3">Reminders sent</th><th className="px-4 py-3">Status</th><th className="px-4 py-3"><span className="sr-only">Actions</span></th></tr>
                    </thead>
                    <tbody className="divide-y divide-line text-body-sm">
                      {d.owing.map((o) => <OwingRow key={o.charge_id} o={o} onDone={data.reload} />)}
                    </tbody>
                  </table>
                </div>
              )}
          </Reveal>

          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
            {d.companies.map((co) => <RulesCard key={co.company_id} co={co} canEdit={!!d.can_edit_settings} onSaved={data.reload} />)}
            <Reveal className="card p-5">
              <h2 className="text-headline-md">Reminders sent</h2>
              {d.reminders.length === 0 ? <p className="mt-3 text-body-sm text-muted">No rent reminders in the last 30 days.</p> : (
                <ul className="mt-3 flex flex-col gap-2.5" data-testid="reminders">
                  {d.reminders.slice(0, 15).map((r) => (
                    <li key={r.reminder_id} className="rounded-md border border-line bg-sunken p-3">
                      <div className="flex items-center justify-between gap-2"><span className="text-label-md">{r.tenant_name ?? r.lease_id}</span><Badge tone={reminderTone(r.status)} dot>{reminderText(r.status, r.mode)}</Badge></div>
                      <p className="mt-1 text-label-sm text-muted">{KIND[r.kind] ?? r.kind} · {money(r.amount, r.currency)} due {day(r.due_date)} · {r.channel ?? '—'} · {ago(r.sent_at)}</p>
                      {r.error_message && <p className="mt-1 text-label-sm text-bad">{r.error_message}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </Reveal>
            <Reveal className="card p-5">
              <h2 className="text-headline-md">Rent escalations</h2>
              {d.escalations.length === 0 ? <p className="mt-3 text-body-sm text-muted">No open rent escalations.</p> : (
                <ul className="mt-3 flex flex-col gap-2.5" data-testid="escalations">
                  {d.escalations.map((e) => (
                    <li key={e.escalation_id} className="rounded-md border border-bad/40 bg-sunken p-3">
                      <div className="flex items-center justify-between gap-2"><span className="text-label-md">{e.tenant_name ?? e.lease_id}</span><Link to="/approvals"><Badge tone="bad" dot>#{e.escalation_id} · {e.status.toLowerCase()}</Badge></Link></div>
                      {e.description && <p className="mt-1 text-body-sm">{e.description}</p>}
                      <p className="mt-1 text-label-sm text-muted">{ago(e.created_at)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Reveal>
            <Reveal className="card p-5">
              <h2 className="text-headline-md">Payment decisions</h2>
              {d.decisions.length === 0 ? <p className="mt-3 text-body-sm text-muted">No payments confirmed or rejected yet.</p> : (
                <ul className="mt-3 flex flex-col gap-2.5" data-testid="decisions">
                  {d.decisions.map((p) => (
                    <li key={p.payment_id} className="rounded-md border border-line bg-sunken p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className={cn('flex items-center gap-1.5 text-label-md')}>{p.status === 'CONFIRMED' ? <CheckCircle2 className="h-4 w-4 text-ok" /> : <XCircle className="h-4 w-4 text-bad" />}{p.tenant_name ?? p.lease_id}</span>
                        <Badge tone={p.status === 'CONFIRMED' ? 'ok' : 'bad'} dot>{p.status === 'CONFIRMED' ? 'Confirmed' : 'Rejected'}{p.amount !== null ? ` ${money(p.amount, p.currency)}` : ''}</Badge>
                      </div>
                      <p className="mt-1 text-label-sm text-muted">{p.source === 'staff' ? 'Recorded by staff' : 'Tenant claim'} · {ago(p.decided_at)}</p>
                      {p.decision_note && <p className="mt-1 text-body-sm">Note: {p.decision_note}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </Reveal>
          </div>
        </>
      )}
    </Page>
  );
}
