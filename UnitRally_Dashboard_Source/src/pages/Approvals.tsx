/**
 * Approvals queue, live from FastAPI:
 *   GET  /api/v1/approvals                                paused maintenance runs + open escalations
 *   POST /api/v1/approvals/maintenance/decision           resume human_approval_node (approve / reject)
 *   POST /api/v1/approvals/renewals/{id}/decision         renewal request: approve / request_info / decline
 *   POST /api/v1/approvals/escalations/{id}/decision      resolve / dismiss
 *   GET  /api/v1/approvals/audit                          decisions log
 *
 * Decisions resume the real workflow, so there is no undo.
 */
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, FileSignature, HardHat, MessageCircleQuestion, PartyPopper, Search, ShieldCheck, XCircle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ApiError, apiGet, apiPost } from '@/lib/api/client';
import { setApprovalCount } from '@/lib/api/approvalsCount';
import type {
  ApprovalAuditEntry, ApprovalsQueue, Escalation, MaintenanceApproval, MaintenanceDecisionResult,
  RenewalApproval, RenewalDecision, RenewalDecisionResult,
} from '@/lib/api/types';
import { day, daysLeft, money, noticeText } from '@/lib/renewals';
import { useApi } from '@/lib/api/useApi';
import { cn } from '@/lib/utils';
import { ago, SectionError, Skeleton } from '@/components/live/states';
import { Badge, Page, PageHeader, Reveal, Segmented, type Tone } from '@/components/ui';

const urgencyTone = (u: string | null): Tone => {
  const v = (u || '').toLowerCase();
  return v === 'emergency' || v === 'critical' ? 'bad' : v === 'high' ? 'warn' : v === 'medium' ? 'info' : 'neutral';
};
const cap = (s: string | null | undefined) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

type Done = { kind: 'ok' | 'no'; title: string; text?: string };

function DoneCard({ done }: { done: Done }) {
  return (
    <motion.div initial={{ opacity: 0, rotateY: -90 }} animate={{ opacity: 1, rotateY: 0 }} transition={{ duration: 0.4 }}
      className={cn('flex flex-col items-center justify-center gap-2 rounded-lg border p-5 text-center',
        done.kind === 'ok' ? 'border-forest bg-forest text-cream dark:border-lime/50' : 'border-line bg-sunken text-ink')}>
      {done.kind === 'ok' ? <CheckCircle2 className="h-7 w-7 text-lime" /> : <XCircle className="h-7 w-7 text-muted" />}
      <p className="text-title-md">{done.title}</p>
      {done.text && <p className={cn('text-body-sm', done.kind === 'ok' ? 'text-cream/70' : 'text-muted')}>{done.text}</p>}
      <p className={cn('text-label-sm', done.kind === 'ok' ? 'text-cream/60' : 'text-muted')}>Saved to the audit log</p>
    </motion.div>
  );
}

function useDecision() {
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  return { busy, setBusy, done, setDone };
}

function MaintenanceCard({ a, onChanged }: { a: MaintenanceApproval; onChanged: () => void }) {
  const [note, setNote] = useState('');
  const { busy, setBusy, done, setDone } = useDecision();
  const vendor = a.proposed_vendor?.name || a.proposed_vendor?.vendor_id || 'Proposed vendor';
  const emergency = urgencyTone(a.urgency) === 'bad';

  async function decide(decision: 'approve' | 'reject') {
    setBusy(decision);
    try {
      const r = await apiPost<MaintenanceDecisionResult>('/api/v1/approvals/maintenance/decision', {
        thread_id: a.thread_id, interrupt_id: a.interrupt_id, decision, note: note.trim() || undefined,
      });
      setDone(decision === 'approve'
        ? { kind: 'ok', title: `${vendor} approved`, text: `${r.final_response ?? 'The maintenance workflow continued.'} ${r.tenant_notified ? 'The tenant and the vendor were messaged.' : 'The tenant could not be messaged automatically; please contact them.'}` }
        : { kind: 'no', title: 'Vendor rejected', text: 'The ticket now needs a vendor picked by hand.' });
      setTimeout(onChanged, 2500);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        toast.info('This approval was already decided. Refreshing the queue.');
        onChanged();
      } else {
        toast.error(`Couldn’t ${decision} this vendor. ${e instanceof Error ? e.message : ''}`);
      }
    } finally {
      setBusy(null);
    }
  }

  if (done) return <DoneCard done={done} />;
  return (
    <div data-testid="maintenance-approval" className={cn('flex flex-col gap-3 rounded-lg border bg-card p-5',
      emergency ? 'border-bad/60 shadow-[0_0_0_3px_rgb(220_38_38/.08)]' : 'border-line')}>
      <div className="flex items-center justify-between gap-2">
        <Badge tone={urgencyTone(a.urgency)} dot>{emergency && <AlertTriangle className="-ml-0.5 h-3 w-3" />}Vendor approval · {cap(a.urgency) || 'Normal'}</Badge>
        <span className="text-label-sm text-muted">{ago(a.paused_at)}</span>
      </div>
      <div>
        <h3 className="font-display text-headline-md">Approve {vendor} for {a.category ?? 'this repair'}?</h3>
        <p className="mt-0.5 text-body-sm text-muted">{[a.unit_id, a.ticket_id && `ticket #${a.ticket_id}`].filter(Boolean).join(' · ')}</p>
        {a.description && <p className="mt-2 text-body-sm">“{a.description}”</p>}
      </div>
      <dl className="grid grid-cols-2 gap-2 text-body-sm">
        <div className="rounded-md border border-line p-2.5"><dt className="text-label-sm text-muted">Vendor</dt><dd className="flex items-center gap-1.5"><HardHat className="h-3.5 w-3.5" />{vendor}{a.proposed_vendor?.phone ? ` · ${a.proposed_vendor.phone}` : ''}</dd></div>
        <div className="rounded-md border border-line p-2.5"><dt className="text-label-sm text-muted">Requested on</dt><dd>{cap(a.channel) || '—'}{a.requester ? ` · ${a.requester}` : ''}</dd></div>
      </dl>
      {a.strategy_used && <p className="text-label-sm text-muted">Matched by: {a.strategy_used.replace(/_/g, ' ')}</p>}
      <label htmlFor={`note-${a.interrupt_id}`} className="sr-only">Optional note</label>
      <input id={`note-${a.interrupt_id}`} className="input" placeholder="Optional note for the audit log…" value={note} onChange={(e) => setNote(e.target.value)} disabled={!!busy} />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!!busy} onClick={() => void decide('approve')}
          className={cn(emergency ? 'btn bg-bad text-white hover:bg-bad/90' : 'btn-primary', 'flex-1')}>
          <CheckCircle2 className="hidden h-4 w-4 sm:block" /> {busy === 'approve' ? 'Approving…' : 'Approve vendor'}
        </button>
        <button type="button" disabled={!!busy} onClick={() => void decide('reject')} className="btn-ghost flex-1">
          {busy === 'reject' ? 'Rejecting…' : 'Reject'}
        </button>
      </div>
      <p className="text-label-sm text-muted">Your decision resumes the maintenance workflow and can’t be undone.</p>
    </div>
  );
}

function RenewalCard({ r, onChanged }: { r: RenewalApproval; onChanged: () => void }) {
  const [note, setNote] = useState('');
  const { busy, setBusy, done, setDone } = useDecision();
  const negotiation = r.intent === 'NEGOTIATION';
  const left = daysLeft(r.lease_end_date);
  const latest = r.messages.length ? r.messages[r.messages.length - 1] : null;

  async function decide(decision: RenewalDecision) {
    if (decision === 'request_info' && !note.trim()) {
      toast.info('Write the question for the tenant in the note box first.');
      return;
    }
    setBusy(decision);
    try {
      const res = await apiPost<RenewalDecisionResult>(`/api/v1/approvals/renewals/${r.notification_id}/decision`, {
        decision, note: note.trim() || undefined,
      });
      const told = noticeText(res.tenant_notification_status, res.tenant_notification_mode);
      setDone(decision === 'approve' ? { kind: 'ok', title: 'Renewal approved', text: told }
        : decision === 'request_info' ? { kind: 'ok', title: 'Question sent', text: `${told} The request stays open until you decide.` }
          : { kind: 'no', title: 'Renewal declined', text: told });
      setTimeout(onChanged, 2500);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        toast.info('This renewal request was already decided. Refreshing the queue.');
        onChanged();
      } else {
        toast.error(`Couldn’t save this decision. ${e instanceof Error ? e.message : ''}`);
      }
    } finally {
      setBusy(null);
    }
  }

  if (done) return <DoneCard done={done} />;
  return (
    <div data-testid="renewal-approval" className="flex flex-col gap-3 rounded-lg border border-line bg-card p-5">
      <div className="flex items-center justify-between gap-2">
        <Badge tone={negotiation ? 'warn' : 'info'} dot><FileSignature className="-ml-0.5 h-3 w-3" />{negotiation ? 'Renewal · wants to discuss terms' : 'Renewal · wants to renew'}</Badge>
        <span className="text-label-sm text-muted">{ago(r.updated_at || r.created_at)}</span>
      </div>
      <div>
        <h3 className="font-display text-headline-md">{negotiation ? 'Negotiate' : 'Renew'} the lease for {r.tenant_name ?? r.tenant_id}?</h3>
        <p className="mt-0.5 text-body-sm text-muted">{[r.property_address, r.unit_id, `lease ${r.lease_id}`, `request #${r.notification_id}`].filter(Boolean).join(' · ')}</p>
        {latest?.text && <p className="mt-2 text-body-sm">“{latest.text}”</p>}
        {r.status === 'INFO_REQUESTED' && r.manager_note && (
          <p className="mt-2 flex items-start gap-1.5 text-body-sm text-muted"><MessageCircleQuestion className="mt-0.5 h-4 w-4 shrink-0" />You asked: {r.manager_note}</p>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-2 text-body-sm">
        <div className="rounded-md border border-line p-2.5"><dt className="text-label-sm text-muted">Lease ends</dt><dd className="num">{day(r.lease_end_date)}{left !== null ? ` · ${left} days` : ''}</dd></div>
        <div className="rounded-md border border-line p-2.5"><dt className="text-label-sm text-muted">Current rent</dt><dd className="num">{money(r.monthly_rent, r.currency)}/mo</dd></div>
        {(r.proposed_rent || r.requested_term_months) && (
          <div className="col-span-2 rounded-md border border-line p-2.5"><dt className="text-label-sm text-muted">Tenant asked for</dt>
            <dd>{[r.proposed_rent ? `${money(r.proposed_rent, r.currency)}/mo` : null, r.requested_term_months ? `${r.requested_term_months}-month term` : null].filter(Boolean).join(' · ')}</dd></div>
        )}
        <div className="col-span-2 rounded-md border border-line p-2.5"><dt className="text-label-sm text-muted">Reply goes to</dt><dd>{cap(r.channel) || 'Stored contact'}{r.contact ? ` · ${r.contact}` : ''}</dd></div>
      </dl>
      {r.messages.length > 1 && <p className="text-label-sm text-muted">{r.messages.length} messages from the tenant on this request.</p>}
      <label htmlFor={`renewal-note-${r.notification_id}`} className="sr-only">Note or question for the tenant</label>
      <input id={`renewal-note-${r.notification_id}`} className="input" placeholder="Note for the tenant (required to ask for more information)…" value={note} onChange={(e) => setNote(e.target.value)} disabled={!!busy} />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!!busy} onClick={() => void decide('approve')} className="btn-primary flex-1">
          <CheckCircle2 className="hidden h-4 w-4 sm:block" /> {busy === 'approve' ? 'Approving…' : 'Approve renewal'}
        </button>
        <button type="button" disabled={!!busy} onClick={() => void decide('request_info')} className="btn-ghost flex-1">
          {busy === 'request_info' ? 'Sending…' : 'Request more info'}
        </button>
        <button type="button" disabled={!!busy} onClick={() => void decide('decline')} className="btn-ghost flex-1">
          {busy === 'decline' ? 'Declining…' : 'Decline'}
        </button>
      </div>
      <p className="text-label-sm text-muted">The tenant is messaged with your decision on the channel they used. It can’t be undone.</p>
    </div>
  );
}

/** Readable escalation reasons (backend app/escalations.py). */
const REASON_LABEL: Record<string, string> = {
  EMERGENCY: 'Emergency', TENANT_REQUESTED_HUMAN: 'Asked for a person', FAQ_HANDOFF: 'Question the AI couldn’t answer',
  WORKFLOW_ERROR: 'AI error', RENEWAL_HANDOFF: 'Lease renewal', RENT_OVERDUE: 'Rent overdue',
};
const reasonLabel = (r: string) => REASON_LABEL[r] ?? r.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());

function EscalationCard({ e, onChanged }: { e: Escalation; onChanged: () => void }) {
  const [note, setNote] = useState('');
  const { busy, setBusy, done, setDone } = useDecision();
  const tone = urgencyTone(e.escalation_priority);

  async function decide(decision: 'resolve' | 'dismiss') {
    setBusy(decision);
    try {
      await apiPost(`/api/v1/approvals/escalations/${e.escalation_id}/decision`, { decision, note: note.trim() || undefined });
      setDone(decision === 'resolve' ? { kind: 'ok', title: `Escalation #${e.escalation_id} resolved` } : { kind: 'no', title: `Escalation #${e.escalation_id} dismissed` });
      setTimeout(onChanged, 2000);
    } catch (err) {
      toast.error(`Couldn’t update escalation #${e.escalation_id}. ${err instanceof Error ? err.message : ''}`);
    } finally {
      setBusy(null);
    }
  }

  if (done) return <DoneCard done={done} />;
  return (
    <div data-testid="escalation" className={cn('flex flex-col gap-3 rounded-lg border bg-card p-5',
      tone === 'bad' ? 'border-bad/60 shadow-[0_0_0_3px_rgb(220_38_38/.08)]' : 'border-line')}>
      <div className="flex items-center justify-between gap-2">
        <Badge tone={tone === 'neutral' ? 'warn' : tone} dot>{tone === 'bad' && <AlertTriangle className="-ml-0.5 h-3 w-3" />}{cap(e.escalation_priority.toLowerCase())} · {reasonLabel(e.escalation_reason)}</Badge>
        <span className="text-label-sm text-muted">{ago(e.created_at)}</span>
      </div>
      <div>
        <h3 className="font-display text-headline-md">{e.description || e.escalation_reason}</h3>
        <p className="mt-0.5 text-body-sm text-muted">Escalation #{e.escalation_id} · {e.status}{e.assigned_to ? ` · ${e.assigned_to}` : ''}
          {[e.tenant_id, e.lease_id && `lease ${e.lease_id}`].filter(Boolean).length > 0 && <> · {[e.tenant_id, e.lease_id && `lease ${e.lease_id}`].filter(Boolean).join(', ')}</>}</p>
        {e.escalation_reason === 'RENT_OVERDUE' && <Link to="/rent" className="mt-1 inline-block text-label-md underline-offset-2 hover:underline" data-testid="rent-link">Open Rent to record a payment or put it on hold</Link>}
      </div>
      <label htmlFor={`esc-note-${e.escalation_id}`} className="sr-only">Optional note</label>
      <input id={`esc-note-${e.escalation_id}`} className="input" placeholder="What did you do? (saved to the audit log)" value={note} onChange={(ev) => setNote(ev.target.value)} disabled={!!busy} />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!!busy} onClick={() => void decide('resolve')} className={cn(tone === 'bad' ? 'btn bg-bad text-white hover:bg-bad/90' : 'btn-primary', 'flex-1')}>
          <CheckCircle2 className="hidden h-4 w-4 sm:block" /> {busy === 'resolve' ? 'Saving…' : 'Mark resolved'}
        </button>
        <button type="button" disabled={!!busy} onClick={() => void decide('dismiss')} className="btn-ghost flex-1">{busy === 'dismiss' ? 'Saving…' : 'Dismiss'}</button>
      </div>
    </div>
  );
}

export default function Approvals() {
  const [tab, setTab] = useState<'queue' | 'log'>('queue');
  const queue = useApi(() => apiGet<ApprovalsQueue>('/api/v1/approvals'));

  // Keep the sidebar badge in step with what this page shows.
  useEffect(() => {
    if (queue.status === 'ok') setApprovalCount(queue.data.total);
  }, [queue.status, queue.data]);

  const total = queue.data?.total;
  const errors = queue.data?.errors ?? {};
  return (
    <Page>
      <Reveal>
        <PageHeader title="Approvals" subtitle="Decisions the AI can’t make alone: vendor assignments paused for your OK, tenants’ lease renewal requests, and conversations it escalated to you." />
      </Reveal>
      <Reveal className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Approvals view" value={tab} onChange={setTab}
          options={[{ value: 'queue', label: total === undefined ? 'Pending' : `Pending (${total})` }, { value: 'log', label: 'Audit log' }]} />
        <p className="flex items-center gap-1.5 text-label-sm text-muted"><ShieldCheck className="h-4 w-4" /> Every decision is saved with who, what and when.</p>
      </Reveal>

      {tab === 'queue' ? (
        <>
          {queue.status === 'error' && <SectionError what="the approvals queue" error={queue.error} onRetry={queue.reload} />}
          {queue.status === 'loading' && <div className="grid grid-cols-1 gap-4 md:grid-cols-2"><Skeleton className="h-56" /><Skeleton className="h-56" /></div>}
          {queue.status === 'ok' && (
            <>
              {queue.data.total === 0 && Object.keys(errors).length === 0 && (
                <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}
                  className="flex items-center gap-4 rounded-lg border border-forest bg-forest p-5 text-cream dark:border-lime/40">
                  <PartyPopper className="h-8 w-8 text-lime" />
                  <div>
                    <p className="text-title-md">You’re all caught up</p>
                    <p className="text-body-sm text-cream/70">New vendor approvals, renewal requests and escalations will show up here.</p>
                  </div>
                </motion.div>
              )}

              <section aria-label="Vendor approvals" className="flex flex-col gap-3">
                <h2 className="text-headline-md">Vendor approvals <span className="text-label-md text-muted">({queue.data.maintenance.length})</span></h2>
                {errors.maintenance && <SectionError what="paused maintenance requests" error={errors.maintenance} onRetry={queue.reload} />}
                {!errors.maintenance && queue.data.maintenance.length === 0 && (
                  <p className="text-body-sm text-muted">No maintenance requests are waiting for a vendor decision.</p>
                )}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <AnimatePresence>
                    {queue.data.maintenance.map((a) => <Reveal key={a.interrupt_id}><MaintenanceCard a={a} onChanged={queue.reload} /></Reveal>)}
                  </AnimatePresence>
                </div>
              </section>

              <section aria-label="Renewal requests" className="flex flex-col gap-3">
                <h2 className="text-headline-md">Renewal requests <span className="text-label-md text-muted">({(queue.data.renewals ?? []).length})</span></h2>
                {errors.renewals && <SectionError what="renewal requests" error={errors.renewals} onRetry={queue.reload} />}
                {!errors.renewals && (queue.data.renewals ?? []).length === 0 && <p className="text-body-sm text-muted">No tenants are waiting for a renewal decision.</p>}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {(queue.data.renewals ?? []).map((r) => <Reveal key={r.notification_id}><RenewalCard r={r} onChanged={queue.reload} /></Reveal>)}
                </div>
              </section>

              <section aria-label="Escalations" className="flex flex-col gap-3">
                <h2 className="text-headline-md">Escalations <span className="text-label-md text-muted">({queue.data.escalations.length})</span></h2>
                {errors.escalations && <SectionError what="escalations" error={errors.escalations} onRetry={queue.reload} />}
                {!errors.escalations && queue.data.escalations.length === 0 && <p className="text-body-sm text-muted">No open escalations.</p>}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {queue.data.escalations.map((e) => <Reveal key={e.escalation_id}><EscalationCard e={e} onChanged={queue.reload} /></Reveal>)}
                </div>
              </section>
            </>
          )}
        </>
      ) : <AuditLog />}
    </Page>
  );
}

function AuditLog() {
  const log = useApi(() => apiGet<ApprovalAuditEntry[]>('/api/v1/approvals/audit?limit=100'));
  const [q, setQ] = useState('');
  const rows = useMemo(() => (log.data ?? []).filter((r) => `${r.action} ${r.details} ${r.actor}`.toLowerCase().includes(q.toLowerCase())), [log.data, q]);
  return (
    <Reveal className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
        <h2 className="text-headline-md">Audit log</h2>
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <label htmlFor="audit-q" className="sr-only">Search the audit log</label>
          <input id="audit-q" className="input pl-9" placeholder="Search decisions…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {log.status === 'error' && <div className="p-4"><SectionError what="the audit log" error={log.error} onRetry={log.reload} /></div>}
      {log.status === 'loading' && <div className="p-4"><Skeleton className="h-24" /></div>}
      {log.status === 'ok' && (rows.length === 0
        ? <p className="p-4 text-body-sm text-muted">{log.data.length === 0 ? 'No decisions yet. Vendor, renewal and escalation decisions will be listed here.' : 'Nothing matches.'}</p>
        : (
          <div className="scroll-x">
            <table className="w-full min-w-[720px] text-left">
              <thead className="bg-sunken text-label-md text-muted">
                <tr><th className="px-4 py-3">Decision</th><th className="px-4 py-3">Details</th><th className="px-4 py-3">By</th><th className="px-4 py-3">When</th></tr>
              </thead>
              <tbody className="divide-y divide-line text-body-sm">
                {rows.map((r, i) => (
                  <tr key={r.log_id ?? i}>
                    <td className="px-4 py-3"><Badge tone={r.action === 'ESCALATION_DECISION' ? 'neutral' : 'info'} dot>{r.action === 'MAINTENANCE_APPROVAL_DECISION' ? 'Vendor approval' : r.action === 'RENEWAL_DECISION' ? 'Lease renewal' : 'Escalation'}</Badge></td>
                    <td className="px-4 py-3">{r.details}</td>
                    <td className="px-4 py-3">{r.actor}</td>
                    <td className="px-4 py-3 text-muted num">{r.timestamp ? new Date(r.timestamp).toLocaleString() : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </Reveal>
  );
}
