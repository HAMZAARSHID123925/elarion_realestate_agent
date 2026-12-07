import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Clock, Headphones, Phone, Undo2, XCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { approvals as approvalList, kpis, liveCalls, savingsOf, STAFF_HOURLY_COST, type Approval, type Period } from '@/data/mock';
import { cn, mmss, money, useInterval } from '@/lib/utils';
import { useStore } from '@/state/store';
import { Badge, ChannelIcon, CountUp, Segmented, Sparkline, TiltCard, channelName, type Tone } from '@/components/ui';

/* ------------------------------- AI core orb ------------------------------- */

export function AIOrb({ size = 56 }: { size?: number }) {
  return (
    <div className="relative shrink-0" style={{ width: size, height: size, perspective: 220 }} aria-hidden="true">
      <div className="p3d absolute inset-0">
        <span className="absolute inset-0 rounded-full border-2 border-lime" style={{ animation: 'orbit-a 4.5s linear infinite' }} />
        <span className="absolute inset-0 rounded-full border-2 border-lime/60" style={{ animation: 'orbit-b 6.5s linear infinite' }} />
        <span className="absolute inset-[6px] rounded-full border border-lime/40" style={{ animation: 'orbit-c 8s linear infinite' }} />
      </div>
      <span className="absolute left-1/2 top-1/2 h-1/3 w-1/3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-lime" style={{ animation: 'core-glow 2.2s ease-in-out infinite' }} />
    </div>
  );
}

/* --------------------------------- KPI row --------------------------------- */

export function KpiRow() {
  const [period, setPeriod] = useState<Period>('today');
  const { pendingCount, emergencyActive } = useStore();
  const k = kpis[period];
  const cards = [
    { label: 'Conversations handled by AI', value: k.convos, note: k.deltaConvos, trend: k.trend, tone: 'ok' as const },
    { label: 'Missed calls recovered', value: k.missed, note: k.deltaMissed, trend: k.trend.map((v, i) => v * 0.2 + i * 2), tone: 'ok' as const },
    { label: 'Staff hours saved', value: k.hours, decimals: k.hours % 1 ? 1 : 0, suffix: 'h', note: `${k.automation}% fully automated`, trend: k.trend.map((v) => v * 0.13), tone: 'ok' as const },
    { label: 'Estimated savings', value: savingsOf(k.hours), prefix: '$', note: `At $${STAFF_HOURLY_COST} per staff hour`, trend: k.trend.map((v) => v * 3.8), tone: 'ok' as const },
  ];
  return (
    <section aria-label="What the AI did for you" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-headline-md">What the AI did for you</h2>
        <Segmented label="KPI period" value={period} onChange={setPeriod}
          options={[{ value: 'today', label: 'Today' }, { value: '7d', label: '7 days' }, { value: '30d', label: '30 days' }]} />
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        {cards.map((c) => (
          <TiltCard key={c.label} className="card flex min-h-[148px] flex-col justify-between overflow-hidden p-3.5 sm:p-4">
            <p className="text-body-sm text-muted">{c.label}</p>
            <p className="mt-2 font-display text-[26px] font-bold leading-none tracking-tight sm:text-[32px]">
              <CountUp value={c.value} decimals={c.decimals} prefix={c.prefix} suffix={c.suffix} />
            </p>
            <div className="mt-3 flex items-end justify-between gap-3">
              <span className="text-label-sm text-ok-ink dark:text-lime">{c.note}</span>
              <Sparkline data={c.trend} className="hidden h-7 w-16 shrink-0 min-[420px]:block" stroke="currentColor" />
            </div>
          </TiltCard>
        ))}
        <TiltCard className={cn('card col-span-2 flex min-h-[148px] flex-col justify-between overflow-hidden p-3.5 sm:p-4 xl:col-span-1', pendingCount > 0 && 'border-bad/40')}>
          <p className="flex items-center justify-between text-body-sm text-muted">Waiting for your OK {pendingCount > 0 && <span className="live-dot red" />}</p>
          <p className="mt-2 font-display text-[26px] font-bold leading-none sm:text-[32px]"><CountUp value={pendingCount} duration={400} /></p>
          <div className="mt-3 flex items-end justify-between">
            <span className={cn('text-label-sm', pendingCount ? 'text-bad-ink dark:text-[#FCA5A5]' : 'text-ok-ink dark:text-lime')}>
              {pendingCount === 0 ? 'All clear, nice work' : emergencyActive ? '1 emergency pinned' : 'Review below'}
            </span>
            <Link to="/approvals" className="text-label-sm underline-offset-2 hover:underline">Open</Link>
          </div>
        </TiltCard>
      </div>
    </section>
  );
}

/* --------------------------- Live AI command center --------------------------- */

export function LiveCommandCenter({ large }: { large?: boolean }) {
  const { taken, toggleTake } = useStore();
  const [active, setActive] = useState(0);
  const [tick, setTick] = useState(0);
  const [start, setStart] = useState(0);
  const [secs, setSecs] = useState(0);
  useInterval(() => setTick((t) => t + 1), 1700);
  useInterval(() => setSecs((s) => s + 1), 1000);
  const call = liveCalls[active];
  const isTaken = !!taken[call.id];
  const n = call.lines.length;
  const step = ((tick - start) % (n + 3)) + 1;
  const shown = isTaken ? n : Math.min(n, step);
  const lines = call.lines.slice(0, shown);
  const typing = !isTaken && shown < n;
  const bars = useMemo(() => Array.from({ length: large ? 44 : 32 }, (_, i) => ({ h: 10 + ((i * 37) % 26), d: ((i * 0.11) % 1).toFixed(2) })), [large]);

  return (
    <section id="live" aria-label="Live AI command center" className="on-dark flex flex-col gap-4 rounded-xl border border-forest-500/70 bg-forest p-5 text-cream shadow-lift dark:bg-forest-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <AIOrb size={48} />
          <div>
            <h2 className="flex items-center gap-2 text-headline-md text-cream"><span className="live-dot" /> Live now · {liveCalls.length} conversations</h2>
            <p className="text-body-sm text-cream/60">2 voice calls and 1 WhatsApp chat handled by AI</p>
          </div>
        </div>
        <span className="rounded-full border border-lime/30 bg-lime/10 px-3 py-1 text-label-sm text-lime">Answered in 1.2 s on average</span>
      </div>

      <div role="tablist" aria-label="Live conversations" className="thin-scroll -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:px-0 sm:pb-0">
        {liveCalls.map((c, i) => {
          const sel = i === active;
          return (
            <button key={c.id} type="button" role="tab" aria-selected={sel} onClick={() => { setActive(i); setStart(tick); }}
              className={cn('relative min-w-[168px] rounded-md border p-3 text-left transition sm:min-w-0', sel ? 'border-lime bg-forest-600 shadow-glow' : 'border-white/10 bg-white/[0.03] hover:border-white/25')}>
              <span className="flex items-center justify-between text-label-sm text-cream/60">
                <span className="flex items-center gap-1.5"><ChannelIcon channel={c.channel} className="h-3.5 w-3.5" /> {channelName(c.channel)}</span>
                <span className="num text-lime">{mmss(c.startSec + secs)}</span>
              </span>
              <span className="mt-1 block text-title-md text-cream">{c.name}</span>
              <span className="block truncate text-body-sm text-cream/60">{c.intent}</span>
              {taken[c.id] && <span className="absolute right-2 top-9 rounded-full bg-warn px-1.5 text-[10px] font-bold text-forest">YOU</span>}
            </button>
          );
        })}
      </div>

      <AnimatePresence>
        {isTaken && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="flex items-center justify-between gap-2 rounded-md border border-warn/50 bg-warn/15 px-3 py-2 text-label-md text-[#FDE68A]">
              <span className="flex items-center gap-2"><Headphones className="h-4 w-4" /> You’re live with {call.first}. The AI is paused and listening.</span>
              <span className="flex items-center gap-1.5"><span className="live-dot red" /> Mic on</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className={cn('grid gap-4', large ? 'lg:grid-cols-[300px_1fr]' : 'md:grid-cols-[230px_1fr]')}>
        <div className="flex flex-col gap-3 rounded-md bg-white/[0.04] p-4">
          <div>
            <p className="text-label-sm text-cream/50">{call.department} · {call.where}</p>
            <p className="text-title-md text-cream">{call.name}</p>
          </div>
          <div className={cn('wave flex h-12 items-center gap-[3px]', isTaken && 'paused')} aria-hidden="true">
            {bars.map((b, i) => <span key={i} style={{ height: b.h, animationDelay: `${b.d}s` }} />)}
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-label-sm text-cream/60"><span>Intent</span><span className="text-cream">{call.intent}</span></div>
            <div className="flex justify-between text-label-sm text-cream/60"><span>AI confidence</span><span className="text-cream num">{call.confidence}%</span></div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <motion.div key={call.id} className="h-full rounded-full bg-lime" initial={{ width: 0 }} animate={{ width: `${call.confidence}%` }} transition={{ duration: 0.8, ease: 'easeOut' }} />
            </div>
          </div>
          <button type="button" onClick={() => toggleTake(call.id)}
            className={cn('btn mt-auto min-h-[44px]', isTaken ? 'border border-warn/60 text-[#FDE68A] hover:bg-warn/10' : 'bg-lime text-forest hover:shadow-glow')}>
            <Headphones className="h-4 w-4" /> {isTaken ? 'Hand back to AI' : 'Take over this call'}
          </button>
        </div>

        <div className={cn('thin-scroll flex flex-col gap-2.5 overflow-y-auto pr-1', large ? 'h-[380px]' : 'h-[300px]')} aria-live="polite" aria-label="Live transcript">
          {lines.map((l, i) => (
            <motion.div key={`${call.id}-${i}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}
              className={cn('flex max-w-[88%] flex-col gap-1', l.from === 'ai' ? 'self-start' : 'self-end items-end')}>
              <span className={cn('text-label-sm', l.from === 'ai' ? 'text-lime' : 'text-cream/50')}>{l.from === 'ai' ? 'UnitRally AI' : call.first}</span>
              <span className={cn('rounded-lg px-3.5 py-2.5 text-body-sm leading-5', l.from === 'ai' ? 'rounded-tl-sm bg-lime/[0.13] text-cream' : 'rounded-tr-sm bg-white/[0.07] text-cream')}>{l.text}</span>
            </motion.div>
          ))}
          {typing && <div className="typing self-start py-1 text-lime" aria-label="AI is typing"><i /><i /><i /></div>}
          <div className="mt-auto flex items-center gap-2 pt-2 text-label-sm text-cream/50">
            <Clock className="h-3.5 w-3.5" /> {isTaken ? 'AI paused while you talk' : call.status}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ approval flip card ------------------------------ */

const kindTone: Record<Approval['kind'], Tone> = { emergency: 'bad', quote: 'warn', payment: 'info', human: 'neutral' };

export function ApprovalCard({ a, full }: { a: Approval; full?: boolean }) {
  const { decisions, decide, undo } = useStore();
  const d = decisions[a.id];
  const [note, setNote] = useState('');
  const flipped = !!d;
  const emergency = a.kind === 'emergency';
  return (
    <div style={{ perspective: 1000 }}>
      <motion.div className="p3d relative" animate={{ rotateY: flipped ? 180 : 0 }} transition={{ duration: 0.6, ease: [0.4, 0, 0.2, 1] }}>
        {/* front */}
        <div className={cn('flex flex-col gap-3 rounded-lg border bg-card p-4 [backface-visibility:hidden]',
            emergency ? 'border-bad/60 shadow-[0_0_0_3px_rgb(220_38_38/.08)]' : 'border-line', full && 'p-5', flipped && 'pointer-events-none')}>
          <div className="flex items-center justify-between gap-2">
            <Badge tone={kindTone[a.kind]} dot>{emergency && <AlertTriangle className="-ml-0.5 h-3 w-3" />}{a.tag}{emergency && ' · Pinned'}</Badge>
            <span className="text-label-sm text-muted">{a.age}</span>
          </div>
          <div>
            <h3 className={cn('font-display', full ? 'text-headline-md' : 'text-title-md')}>{a.title}{a.amount && a.kind !== 'payment' ? <span className="text-muted"> · {money(a.amount)}</span> : null}</h3>
            <p className="mt-0.5 text-body-sm text-muted">{a.where} · {a.detail}</p>
          </div>
          {full && (
            <>
              <label htmlFor={`note-${a.id}`} className="sr-only">Optional note</label>
              <input id={`note-${a.id}`} className="input" placeholder="Optional note for the audit log…" value={note} onChange={(e) => setNote(e.target.value)} />
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={cn(emergency ? 'btn bg-bad text-white hover:bg-bad/90 hover:shadow-lift' : 'btn-primary', 'flex-1')} onClick={() => decide(a.id, 'ok', note || undefined)}>
              <CheckCircle2 className="hidden h-4 w-4 sm:block" /> {a.ok}
            </button>
            <button type="button" className="btn-ghost flex-1" onClick={() => decide(a.id, 'no', note || undefined)}>{a.no}</button>
          </div>
          {full && <Link to={`/conversations?id=${a.conversationId}`} className="text-label-md text-muted underline-offset-2 hover:text-ink hover:underline">View the conversation →</Link>}
        </div>
        {/* back */}
        <div className={cn('absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-lg border p-4 text-center [backface-visibility:hidden] [transform:rotateY(180deg)]',
          d === 'ok' ? 'border-forest bg-forest text-cream dark:border-lime/50' : 'border-line bg-sunken text-ink', !flipped && 'pointer-events-none')}>
          {d === 'ok' ? <CheckCircle2 className="h-7 w-7 text-lime" /> : <XCircle className="h-7 w-7 text-muted" />}
          <p className="text-title-md">{d === 'ok' ? a.okDone : a.noDone}</p>
          <p className={cn('text-label-sm', d === 'ok' ? 'text-cream/60' : 'text-muted')}>Saved to the audit log</p>
          <button type="button" onClick={() => undo(a.id)} className={cn('btn min-h-[32px] px-3', d === 'ok' ? 'text-lime hover:bg-white/10' : 'btn-quiet')}>
            <Undo2 className="h-3.5 w-3.5" /> Undo
          </button>
        </div>
      </motion.div>
    </div>
  );
}

export function ApprovalsPanel() {
  const { pendingCount } = useStore();
  return (
    <section aria-label="Needs your OK" className="card flex flex-col gap-3 p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-headline-md">Needs your OK</h2>
        <motion.span key={pendingCount} initial={{ scale: 1.25 }} animate={{ scale: 1 }}>
          <Badge tone={pendingCount ? 'bad' : 'ok'}>{pendingCount ? `${pendingCount} pending` : 'All done'}</Badge>
        </motion.span>
      </div>
      <p className="-mt-1 text-body-sm text-muted">The AI handled everything else. Decide right here.</p>
      <div className="thin-scroll flex max-h-[520px] flex-col gap-3 overflow-y-auto pr-1">
        {approvalList.map((a) => <ApprovalCard key={a.id} a={a} />)}
      </div>
    </section>
  );
}

export function MiniStat({ icon: Icon, label, value }: { icon: typeof Phone; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-md border border-line bg-card p-3">
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-sunken"><Icon className="h-4 w-4" /></span>
      <div><p className="text-label-sm text-muted">{label}</p><p className="text-title-md num">{value}</p></div>
    </div>
  );
}
