import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, ArrowRight, Clock, GripVertical, HardHat, MapPin, Wrench } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { properties, ticketStages, type Property, type Ticket, type TicketStage } from '@/data/mock';
import { cn, money } from '@/lib/utils';
import { useStore } from '@/state/store';
import { Badge, Drawer, Page, PageHeader, Reveal, Segmented, urgencyTone } from '@/components/ui';

const stageHint: Record<TicketStage, string> = {
  New: 'AI collected the details',
  'Vendor matched': 'Best vendor picked',
  'Waiting approval': 'Needs your OK',
  Scheduled: 'Vendor booked',
  Completed: 'Closed and resident told',
};
const prio = { Emergency: 0, High: 1, Medium: 2, Low: 3 };

function TicketCard({ t, onOpen, onDragStart }: { t: Ticket; onOpen: () => void; onDragStart: (id: string) => void }) {
  const p = properties.find((x) => x.id === t.property)!;
  const emergency = t.priority === 'Emergency' && t.stage !== 'Completed';
  return (
    <motion.div layout layoutId={t.id} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 38 }}>
      <div draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; onDragStart(t.id); }}
        className={cn('group cursor-grab rounded-md border bg-card p-3 shadow-card transition hover:-translate-y-0.5 hover:shadow-lift active:cursor-grabbing',
          emergency ? 'border-bad bg-bad-soft/60 dark:bg-bad-soft/30' : 'border-line')}>
        <button type="button" onClick={onOpen} className="flex w-full flex-col gap-1.5 text-left" aria-label={`${t.id} ${t.title}, open details`}>
          <span className="flex items-center justify-between gap-2">
            <Badge tone={urgencyTone[t.priority]} dot>{emergency && <AlertTriangle className="-ml-0.5 h-3 w-3" />}{t.priority}{emergency && ' · Pinned'}</Badge>
            <GripVertical className="h-4 w-4 text-muted opacity-0 transition group-hover:opacity-100" aria-hidden="true" />
          </span>
          <span className="text-label-md leading-5">{t.title}</span>
          <span className="text-body-sm text-muted">{p.short} · {t.unit}{t.vendor ? ` · ${t.vendor}` : ''}</span>
          <span className="flex items-center justify-between text-label-sm text-muted">
            <span className="flex items-center gap-1 num"><Clock className="h-3 w-3" />{t.note ?? `Open ${t.open}`}</span>
            {t.cost !== undefined && <span className="font-semibold text-ink num">{money(t.cost)}</span>}
          </span>
        </button>
      </div>
    </motion.div>
  );
}

export default function Maintenance() {
  const { tickets, moveTicket } = useStore();
  const [prop, setProp] = useState<'all' | Property['id']>('all');
  const [over, setOver] = useState<TicketStage | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const shown = useMemo(() => tickets.filter((t) => prop === 'all' || t.property === prop), [tickets, prop]);
  const open = tickets.find((t) => t.id === openId);
  const openCount = tickets.filter((t) => t.stage !== 'Completed').length;

  return (
    <Page>
      <Reveal>
        <PageHeader title="Maintenance" subtitle={`${openCount} open tickets across all properties. Emergencies stay pinned on top. Drag a card to move it.`}
          actions={<Segmented label="Property" size="sm" value={prop} onChange={setProp}
            options={[{ value: 'all', label: 'All' }, ...properties.map((p) => ({ value: p.id, label: p.short }))]} />} />
      </Reveal>
      <Reveal className="scroll-x -mx-4 px-4 pb-2 sm:mx-0 sm:px-0">
        <div className="grid min-w-[1100px] grid-cols-5 items-start gap-3">
          {ticketStages.map((s) => {
            const col = shown.filter((t) => t.stage === s).sort((a, b) => prio[a.priority] - prio[b.priority]);
            const hot = over === s;
            return (
              <div key={s} onDragOver={(e) => { e.preventDefault(); setOver(s); }} onDragLeave={() => setOver(null)}
                onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); setOver(null); setDragging(null); const t = tickets.find((x) => x.id === id); if (t && t.stage !== s) moveTicket(id, s); }}
                className={cn('flex min-h-[420px] flex-col gap-2.5 rounded-lg border p-2.5 transition-colors',
                  hot ? 'border-forest bg-lime/20 dark:border-lime dark:bg-lime/10' : 'border-line bg-sunken')}>
                <div className="flex items-center justify-between px-1 pt-1">
                  <div>
                    <h2 className="text-title-md">{s}</h2>
                    <p className="text-label-sm text-muted">{stageHint[s]}</p>
                  </div>
                  <span className={cn('rounded-full px-2 py-0.5 text-label-sm num', s === 'Waiting approval' && col.length ? 'bg-bad text-white' : s === 'Completed' ? 'bg-ok-soft text-ok-ink' : 'bg-card text-muted')}>{col.length}</span>
                </div>
                <AnimatePresence>
                  {col.map((t) => <TicketCard key={t.id} t={t} onOpen={() => setOpenId(t.id)} onDragStart={setDragging} />)}
                </AnimatePresence>
                {col.length === 0 && <p className={cn('rounded-md border border-dashed border-line2 p-4 text-center text-label-sm text-muted', dragging && 'border-forest dark:border-lime')}>Drop here</p>}
              </div>
            );
          })}
        </div>
      </Reveal>

      <Drawer open={!!open} onClose={() => setOpenId(null)} title={open ? `#${open.id}` : ''}>
        {open && (
          <div className="flex flex-col gap-5">
            <div>
              <Badge tone={urgencyTone[open.priority]} dot>{open.priority}</Badge>
              <h3 className="mt-2 text-headline-md">{open.title}</h3>
              <p className="mt-1 flex items-center gap-1.5 text-body-sm text-muted"><MapPin className="h-3.5 w-3.5" />{properties.find((p) => p.id === open.property)!.name} · {open.unit}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-md border border-line p-3"><p className="text-label-sm text-muted">Vendor</p><p className="mt-0.5 flex items-center gap-1.5 text-label-md"><HardHat className="h-3.5 w-3.5" />{open.vendor ?? 'Matching…'}</p></div>
              <div className="rounded-md border border-line p-3"><p className="text-label-sm text-muted">Estimate</p><p className="mt-0.5 text-label-md num">{open.cost !== undefined ? money(open.cost) : '—'}</p></div>
            </div>
            <div>
              <label htmlFor="stage" className="label">Stage</label>
              <select id="stage" className="input mt-1" value={open.stage} onChange={(e) => moveTicket(open.id, e.target.value as TicketStage)}>
                {ticketStages.map((s) => <option key={s}>{s}</option>)}
              </select>
            </div>
            <ol className="flex flex-col gap-2">
              {ticketStages.map((s, i) => {
                const cur = ticketStages.indexOf(open.stage);
                return (
                  <li key={s} className="flex items-center gap-3 text-body-sm">
                    <span className={cn('h-2.5 w-2.5 rounded-full', i < cur ? 'bg-forest dark:bg-lime' : i === cur ? 'bg-lime ring-2 ring-forest dark:ring-lime/40' : 'bg-line2')} />
                    <span className={i <= cur ? 'text-ink' : 'text-muted'}>{s}</span>
                    <span className="ml-auto text-label-sm text-muted">{stageHint[s]}</span>
                  </li>
                );
              })}
            </ol>
            <div className="flex flex-wrap gap-2">
              {open.conversationId && <Link to={`/conversations?id=${open.conversationId}`} className="btn-primary">Open conversation <ArrowRight className="h-4 w-4" /></Link>}
              {open.stage === 'Waiting approval' && <Link to="/approvals" className="btn-ghost"><Wrench className="h-4 w-4" /> Go to approval</Link>}
            </div>
          </div>
        )}
      </Drawer>
    </Page>
  );
}
