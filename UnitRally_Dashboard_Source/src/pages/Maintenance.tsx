/**
 * Maintenance board, live from FastAPI:
 *   GET   /api/v1/maintenance/tickets            board
 *   GET   /api/v1/maintenance/tickets/{id}       drawer (status history)
 *   PATCH /api/v1/maintenance/tickets/{id}       drag / status change
 *   GET   /api/v1/properties/dashboard           property names + filter
 *   GET   /api/v1/tenants?overdue_only=false     tenant names
 *
 * Columns are derived from (status, assignment_status). Only the ticket status can be
 * changed here; vendor columns are set by the maintenance agent (vendor matching +
 * approval), so cards can't be dropped into them.
 */
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Clock, GripVertical, HardHat, MapPin, User, Wrench } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPatch } from '@/lib/api/client';
import type { MaintenanceTicket, MaintenanceTicketDetail, PropertyDashboardResponse, TenantSummary } from '@/lib/api/types';
import { useApi } from '@/lib/api/useApi';
import { cn } from '@/lib/utils';
import type { Urgency } from '@/data/mock';
import { ago, SectionError, Skeleton } from '@/components/live/states';
import { Badge, Drawer, Empty, Page, PageHeader, Reveal, Segmented, urgencyTone } from '@/components/ui';

type Column = 'new' | 'needs_vendor' | 'assigned' | 'in_progress' | 'resolved';

const columns: { id: Column; title: string; hint: string; dropStatus?: string }[] = [
  { id: 'new', title: 'New', hint: 'Reported, vendor not matched yet', dropStatus: 'OPEN' },
  { id: 'needs_vendor', title: 'Needs a vendor', hint: 'AI found no vendor or it was rejected' },
  { id: 'assigned', title: 'Vendor assigned', hint: 'Vendor approved and booked' },
  { id: 'in_progress', title: 'In progress', hint: 'Work has started', dropStatus: 'IN_PROGRESS' },
  { id: 'resolved', title: 'Resolved', hint: 'Fixed and closed', dropStatus: 'RESOLVED' },
];

const statusOptions = [
  { value: 'OPEN', label: 'Open' },
  { value: 'IN_PROGRESS', label: 'In progress' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'CLOSED', label: 'Closed' },
];

export function columnOf(t: Pick<MaintenanceTicket, 'status' | 'assignment_status'>): Column {
  const s = (t.status || 'OPEN').toUpperCase();
  const a = (t.assignment_status || '').toUpperCase();
  if (s === 'RESOLVED' || s === 'CLOSED') return 'resolved';
  if (s === 'IN_PROGRESS') return 'in_progress';
  if (a === 'ASSIGNED' || a === 'DISPATCHED' || s === 'ASSIGNED') return 'assigned';
  if (a === 'NEEDS_MANUAL_ASSIGNMENT') return 'needs_vendor';
  return 'new';
}

export function urgencyOf(u: string | null): Urgency {
  switch ((u || '').toLowerCase()) {
    case 'emergency': case 'critical': return 'Emergency';
    case 'high': return 'High';
    case 'medium': case 'normal': return 'Medium';
    default: return 'Low';
  }
}
const prio: Record<Urgency, number> = { Emergency: 0, High: 1, Medium: 2, Low: 3 };
const titleOf = (t: MaintenanceTicket) => `${t.category.charAt(0).toUpperCase()}${t.category.slice(1)}${t.description ? `: ${t.description}` : ''}`;

function TicketCard({ t, where, onOpen, onDragStart }: { t: MaintenanceTicket; where: string; onOpen: () => void; onDragStart: (id: string) => void }) {
  const u = urgencyOf(t.urgency);
  const emergency = u === 'Emergency' && columnOf(t) !== 'resolved';
  return (
    <motion.div layout layoutId={t.ticket_id} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 38 }}>
      <div draggable data-testid="ticket-card" onDragStart={(e) => { e.dataTransfer.setData('text/plain', t.ticket_id); e.dataTransfer.effectAllowed = 'move'; onDragStart(t.ticket_id); }}
        className={cn('group cursor-grab rounded-md border bg-card p-3 shadow-card transition hover:-translate-y-0.5 hover:shadow-lift active:cursor-grabbing',
          emergency ? 'border-bad bg-bad-soft/60 dark:bg-bad-soft/30' : 'border-line')}>
        <button type="button" onClick={onOpen} className="flex w-full flex-col gap-1.5 text-left" aria-label={`Ticket ${t.ticket_id}, open details`}>
          <span className="flex items-center justify-between gap-2">
            <Badge tone={urgencyTone[u]} dot>{emergency && <AlertTriangle className="-ml-0.5 h-3 w-3" />}{u}{emergency && ' · Pinned'}</Badge>
            <GripVertical className="h-4 w-4 text-muted opacity-0 transition group-hover:opacity-100" aria-hidden="true" />
          </span>
          <span className="line-clamp-3 text-label-md leading-5">{titleOf(t)}</span>
          <span className="text-body-sm text-muted">{where}{t.vendor_id ? ` · ${t.vendor_id}` : ''}</span>
          <span className="flex items-center justify-between text-label-sm text-muted">
            <span className="flex items-center gap-1 num"><Clock className="h-3 w-3" />{ago(t.created_at)}</span>
            <span className="num">#{t.ticket_id}</span>
          </span>
        </button>
      </div>
    </motion.div>
  );
}

export default function Maintenance() {
  const tickets = useApi(() => apiGet<MaintenanceTicket[]>('/api/v1/maintenance/tickets?limit=100'));
  const properties = useApi(() => apiGet<PropertyDashboardResponse>('/api/v1/properties/dashboard?limit=50').then((r) => r.items));
  const tenants = useApi(() => apiGet<TenantSummary[]>('/api/v1/tenants?overdue_only=false&limit=100'));

  // Local overrides for optimistic status changes; cleared on reload.
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [prop, setProp] = useState<string>('all');
  const [over, setOver] = useState<Column | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const list = useMemo(
    () => (tickets.data ?? []).map((t) => (overrides[t.ticket_id] ? { ...t, status: overrides[t.ticket_id] } : t)),
    [tickets.data, overrides],
  );
  const propName = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of properties.data ?? []) m.set(p.property_id, (p.title || p.address || p.property_id).trim());
    return m;
  }, [properties.data]);
  const tenantName = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of tenants.data ?? []) if (t.tenant_name) m.set(t.tenant_id, t.tenant_name.trim());
    return m;
  }, [tenants.data]);

  const whereOf = (t: MaintenanceTicket) =>
    [t.property_id ? propName.get(t.property_id) ?? t.property_id : 'No property', t.unit_id].filter(Boolean).join(' · ');

  const propIds = useMemo(() => [...new Set(list.map((t) => t.property_id).filter((x): x is string => !!x))], [list]);
  const shown = list.filter((t) => prop === 'all' || t.property_id === prop);
  const open = list.find((t) => t.ticket_id === openId);
  const openCount = list.filter((t) => columnOf(t) !== 'resolved').length;

  async function setStatus(id: string, status: string) {
    const t = list.find((x) => x.ticket_id === id);
    if (!t || t.status.toUpperCase() === status) return;
    const before = overrides[id];
    setOverrides((o) => ({ ...o, [id]: status }));
    setSaving(id);
    try {
      await apiPatch(`/api/v1/maintenance/tickets/${encodeURIComponent(id)}`, { status });
      toast.success(`Ticket #${id} moved to ${statusOptions.find((s) => s.value === status)?.label ?? status}`);
    } catch (e) {
      setOverrides((o) => {
        const n = { ...o };
        if (before === undefined) delete n[id]; else n[id] = before;
        return n;
      });
      toast.error(`Couldn’t update ticket #${id}. ${e instanceof Error ? e.message : ''}`);
    } finally {
      setSaving(null);
    }
  }

  function onDrop(col: (typeof columns)[number], id: string) {
    setOver(null);
    setDragging(null);
    if (!id) return;
    if (!col.dropStatus) {
      toast.info('Vendor columns are set by the maintenance agent. Approve vendors on the Approvals page.');
      return;
    }
    void setStatus(id, col.dropStatus);
  }

  // The board's Retry reloads the name lookups too, so one click recovers the whole page.
  const reloadAll = () => {
    setOverrides({});
    tickets.reload();
    if (properties.status === 'error') properties.reload();
    if (tenants.status === 'error') tenants.reload();
  };

  return (
    <Page>
      <Reveal>
        <PageHeader title="Maintenance"
          subtitle={tickets.status === 'ok'
            ? `${openCount} open ticket${openCount === 1 ? '' : 's'}. Emergencies stay pinned on top. Drag a card to In progress or Resolved.`
            : 'Tickets the maintenance agent created from tenant messages.'}
          actions={propIds.length > 1 ? (
            <Segmented label="Property" size="sm" value={prop} onChange={setProp}
              options={[{ value: 'all', label: 'All' }, ...propIds.map((p) => ({ value: p, label: propName.get(p) ?? p }))]} />
          ) : undefined} />
      </Reveal>

      {tickets.status === 'error' && <SectionError what="maintenance tickets" error={tickets.error} onRetry={reloadAll} />}
      {properties.status === 'error' && tickets.status === 'ok' && (
        <SectionError what="property names" error={properties.error} onRetry={properties.reload} />
      )}
      {tenants.status === 'error' && tickets.status === 'ok' && (
        <SectionError what="tenant names" error={tenants.error} onRetry={tenants.reload} />
      )}

      {tickets.status === 'loading' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-5" aria-label="Loading tickets">
          {columns.map((c) => <Skeleton key={c.id} className="h-64" />)}
        </div>
      )}

      {tickets.status === 'ok' && list.length === 0 && (
        <Reveal className="card p-2">
          <Empty icon={<Wrench className="h-6 w-6" />} title="No maintenance tickets yet"
            text="When a tenant reports a repair on WhatsApp or email, the maintenance agent creates a ticket and it shows up here." />
        </Reveal>
      )}

      {tickets.status === 'ok' && list.length > 0 && (
        <Reveal className="scroll-x -mx-4 px-4 pb-2 sm:mx-0 sm:px-0">
          <div className="grid min-w-[1100px] grid-cols-5 items-start gap-3">
            {columns.map((c) => {
              const col = shown.filter((t) => columnOf(t) === c.id).sort((a, b) => prio[urgencyOf(a.urgency)] - prio[urgencyOf(b.urgency)]);
              const hot = over === c.id;
              return (
                <div key={c.id} data-testid={`column-${c.id}`}
                  onDragOver={(e) => { e.preventDefault(); setOver(c.id); }} onDragLeave={() => setOver(null)}
                  onDrop={(e) => { e.preventDefault(); onDrop(c, e.dataTransfer.getData('text/plain')); }}
                  className={cn('flex min-h-[420px] flex-col gap-2.5 rounded-lg border p-2.5 transition-colors',
                    hot && c.dropStatus ? 'border-forest bg-lime/20 dark:border-lime dark:bg-lime/10' : 'border-line bg-sunken')}>
                  <div className="flex items-center justify-between px-1 pt-1">
                    <div>
                      <h2 className="text-title-md">{c.title}</h2>
                      <p className="text-label-sm text-muted">{c.hint}</p>
                    </div>
                    <span className={cn('rounded-full px-2 py-0.5 text-label-sm num', c.id === 'needs_vendor' && col.length ? 'bg-bad text-white' : c.id === 'resolved' ? 'bg-ok-soft text-ok-ink' : 'bg-card text-muted')}>{col.length}</span>
                  </div>
                  <AnimatePresence>
                    {col.map((t) => <TicketCard key={t.ticket_id} t={t} where={whereOf(t)} onOpen={() => setOpenId(t.ticket_id)} onDragStart={setDragging} />)}
                  </AnimatePresence>
                  {col.length === 0 && (
                    <p className={cn('rounded-md border border-dashed border-line2 p-4 text-center text-label-sm text-muted', dragging && c.dropStatus && 'border-forest dark:border-lime')}>
                      {c.dropStatus ? 'Drop here' : 'Set by the AI'}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </Reveal>
      )}

      <Drawer open={!!open} onClose={() => setOpenId(null)} title={open ? `#${open.ticket_id}` : ''}>
        {open && <TicketDetail t={open} where={whereOf(open)} tenant={open.tenant_id ? tenantName.get(open.tenant_id) ?? open.tenant_id : '—'}
          saving={saving === open.ticket_id} onStatus={(s) => void setStatus(open.ticket_id, s)} />}
      </Drawer>
    </Page>
  );
}

function TicketDetail({ t, where, tenant, saving, onStatus }: { t: MaintenanceTicket; where: string; tenant: string; saving: boolean; onStatus: (s: string) => void }) {
  // Reload history whenever the status changes (after a save).
  const detail = useApi(() => apiGet<MaintenanceTicketDetail>(`/api/v1/maintenance/tickets/${encodeURIComponent(t.ticket_id)}`), [t.ticket_id, t.status, saving]);
  const u = urgencyOf(t.urgency);
  const status = t.status.toUpperCase();
  return (
    <div className="flex flex-col gap-5">
      <div>
        <Badge tone={urgencyTone[u]} dot>{u}</Badge>
        <h3 className="mt-2 text-headline-md">{titleOf(t)}</h3>
        <p className="mt-1 flex items-center gap-1.5 text-body-sm text-muted"><MapPin className="h-3.5 w-3.5" />{where}</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-md border border-line p-3"><p className="text-label-sm text-muted">Tenant</p><p className="mt-0.5 flex items-center gap-1.5 text-label-md"><User className="h-3.5 w-3.5" />{tenant}</p></div>
        <div className="rounded-md border border-line p-3"><p className="text-label-sm text-muted">Vendor</p><p className="mt-0.5 flex items-center gap-1.5 text-label-md"><HardHat className="h-3.5 w-3.5" />{t.vendor_id ?? '—'}</p></div>
        <div className="rounded-md border border-line p-3"><p className="text-label-sm text-muted">Assignment</p><p className="mt-0.5 text-label-md">{t.assignment_status.replace(/_/g, ' ').toLowerCase()}</p></div>
        <div className="rounded-md border border-line p-3"><p className="text-label-sm text-muted">Reported</p><p className="mt-0.5 text-label-md num">{t.created_at ? new Date(t.created_at).toLocaleString() : '—'}</p></div>
      </div>
      <div>
        <label htmlFor="ticket-status" className="label">Status</label>
        <select id="ticket-status" className="input mt-1" value={statusOptions.some((s) => s.value === status) ? status : ''} disabled={saving}
          onChange={(e) => onStatus(e.target.value)}>
          {!statusOptions.some((s) => s.value === status) && <option value="" disabled>{t.status}</option>}
          {statusOptions.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>
      <div>
        <h4 className="text-title-md">History</h4>
        {detail.status === 'loading' && <Skeleton className="mt-2 h-16" />}
        {detail.status === 'error' && <div className="mt-2"><SectionError what="ticket history" error={detail.error} onRetry={detail.reload} /></div>}
        {detail.status === 'ok' && (detail.data.status_history.length === 0
          ? <p className="mt-2 text-body-sm text-muted">No status changes recorded.</p>
          : (
            <ol className="mt-2 flex flex-col gap-2">
              {detail.data.status_history.map((h) => (
                <li key={h.log_id} className="flex items-center gap-3 text-body-sm">
                  <span className="h-2.5 w-2.5 rounded-full bg-forest dark:bg-lime" />
                  <span>{h.old_status ? `${h.old_status} → ${h.new_status}` : h.new_status}</span>
                  <span className="ml-auto text-label-sm text-muted num">{h.timestamp ? new Date(h.timestamp).toLocaleString() : ''}</span>
                </li>
              ))}
            </ol>
          ))}
      </div>
    </div>
  );
}
