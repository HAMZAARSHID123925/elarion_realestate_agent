import { AnimatePresence, motion } from 'framer-motion';
import { Check, Headphones, Inbox, Pause, Play, Search, Send, Sparkles, Ticket } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { conversations, workflows, type Channel, type ConvStatus, type Department, type Urgency } from '@/data/mock';
import { cn, mmss, useInterval } from '@/lib/utils';
import { Badge, ChannelIcon, Empty, Page, PageHeader, Reveal, Segmented, channelName, urgencyTone, type Tone } from '@/components/ui';

const statusTone: Record<ConvStatus, Tone> = { 'Waiting for approval': 'warn', Escalated: 'bad', 'Resolved by AI': 'ok', 'In progress': 'info' };

function Recording({ duration }: { duration: string }) {
  const total = Number(duration.split(':')[0]) * 60 + Number(duration.split(':')[1]);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  useInterval(() => setT((v) => { if (v + 1 >= total) { setPlaying(false); return 0; } return v + 1; }), playing ? 1000 : null);
  return (
    <div className="flex flex-col justify-between gap-3 rounded-md bg-forest p-4 text-cream dark:bg-forest-900">
      <div className="flex items-center justify-between text-label-sm"><span className="text-lime">Call recording</span><span className="text-cream/60 num">{mmss(t)} / {duration}</span></div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause recording' : 'Play recording'}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-lime text-forest transition hover:shadow-glow active:scale-95">
          {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
        </button>
        <div className={cn('wave flex h-8 flex-1 items-center gap-[3px] overflow-hidden', !playing && 'paused')} aria-hidden="true">
          {Array.from({ length: 48 }, (_, i) => <span key={i} style={{ height: 8 + ((i * 29) % 22), animationDelay: `${(i * 0.07) % 1}s`, opacity: i / 48 < t / total ? 1 : 0.35 }} />)}
        </div>
      </div>
    </div>
  );
}

function Tracker({ department, step }: { department: Department; step: number }) {
  const steps = workflows[department];
  const pct = ((step - 1) / (steps.length - 1)) * 100;
  return (
    <div className="rounded-md border border-line bg-sunken p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-title-md">{department} workflow · step {step} of {steps.length}</h3>
        <Badge tone={step === steps.length ? 'ok' : 'warn'}>{step === steps.length ? 'Complete' : steps[step - 1]}</Badge>
      </div>
      <div className="scroll-x pb-1">
        <div className="relative min-w-[560px] px-2">
          <div className="absolute left-4 right-4 top-[11px] h-[3px] rounded-full bg-line" />
          <motion.div className="absolute left-4 top-[11px] h-[3px] rounded-full bg-forest dark:bg-lime" initial={{ width: 0 }}
            animate={{ width: `calc((100% - 2rem) * ${pct / 100})` }} transition={{ duration: 1, ease: [0.2, 0, 0, 1] }} />
          <ol className="relative flex justify-between">
            {steps.map((s, i) => {
              const n = i + 1, done = n < step, cur = n === step;
              return (
                <li key={s} className="flex w-0 flex-1 flex-col items-center gap-1.5 text-center">
                  <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.05 * i }}
                    className={cn('relative flex h-6 w-6 items-center justify-center rounded-full border-2 text-[10px] font-bold',
                      done && 'border-forest bg-forest text-lime dark:border-lime dark:bg-lime dark:text-forest',
                      cur && 'border-forest bg-lime text-forest',
                      !done && !cur && 'border-line2 bg-card text-muted')}>
                    {cur && <span className="absolute inset-0 animate-ping rounded-full bg-lime/70" />}
                    <span className="relative">{done ? <Check className="h-3 w-3" strokeWidth={3} /> : n}</span>
                  </motion.span>
                  <span className={cn('px-0.5 text-[10.5px] leading-tight', cur ? 'font-semibold text-ink' : 'text-muted')}>{s}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}

export default function Conversations() {
  const [params, setParams] = useSearchParams();
  const [channel, setChannel] = useState<'all' | Channel>('all');
  const [dept, setDept] = useState<'all' | Department>('all');
  const [urg, setUrg] = useState<'all' | Urgency>('all');
  const [status, setStatus] = useState<'all' | ConvStatus>('all');
  const [q, setQ] = useState('');
  const [extra, setExtra] = useState<Record<string, { from: 'you'; text: string; at: string }[]>>({});
  const [handling, setHandling] = useState<Record<string, boolean>>({});
  const [draft, setDraft] = useState('');
  const detailRef = useRef<HTMLDivElement>(null);

  const list = useMemo(() => conversations.filter((c) =>
    (channel === 'all' || c.channel === channel) && (dept === 'all' || c.department === dept) && (urg === 'all' || c.urgency === urg) &&
    (status === 'all' || c.status === status) && `${c.name} ${c.where} ${c.preview}`.toLowerCase().includes(q.toLowerCase())), [channel, dept, urg, status, q]);

  const selectedId = params.get('id') ?? list[0]?.id ?? conversations[0].id;
  const c = conversations.find((x) => x.id === selectedId) ?? conversations[0];
  const select = (id: string) => {
    setParams({ id }, { replace: true });
    if (window.innerWidth < 1280) setTimeout(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  useEffect(() => setDraft(''), [c.id]);

  const send = () => {
    if (!draft.trim()) return;
    setExtra((e) => ({ ...e, [c.id]: [...(e[c.id] ?? []), { from: 'you', text: draft.trim(), at: 'now' }] }));
    toast.success(`Sent to ${c.name.split(' ')[0]} on WhatsApp`);
    setDraft('');
  };

  const selectCls = 'input min-h-[36px] w-auto py-0 text-label-md';
  return (
    <Page>
      <Reveal><PageHeader title="Conversations" subtitle="Every voice call and WhatsApp chat in one inbox, with the AI’s progress on each request." /></Reveal>

      <Reveal className="card flex flex-wrap items-center gap-2 p-3">
        <Segmented label="Channel" size="sm" value={channel} onChange={setChannel}
          options={[{ value: 'all', label: 'All' }, { value: 'voice', label: 'Voice' }, { value: 'whatsapp', label: 'WhatsApp' }]} />
        <label className="sr-only" htmlFor="f-dept">Department</label>
        <select id="f-dept" className={selectCls} value={dept} onChange={(e) => setDept(e.target.value as typeof dept)}>
          <option value="all">All departments</option>{(['Maintenance', 'Rent', 'Leasing', 'Support'] as const).map((d) => <option key={d}>{d}</option>)}
        </select>
        <label className="sr-only" htmlFor="f-urg">Urgency</label>
        <select id="f-urg" className={selectCls} value={urg} onChange={(e) => setUrg(e.target.value as typeof urg)}>
          <option value="all">Any urgency</option>{(['Emergency', 'High', 'Medium', 'Low'] as const).map((d) => <option key={d}>{d}</option>)}
        </select>
        <label className="sr-only" htmlFor="f-status">Status</label>
        <select id="f-status" className={selectCls} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="all">Any status</option>{(['Waiting for approval', 'Escalated', 'In progress', 'Resolved by AI'] as const).map((d) => <option key={d}>{d}</option>)}
        </select>
        <div className="relative ml-auto w-full sm:w-56">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <label className="sr-only" htmlFor="f-q">Search conversations</label>
          <input id="f-q" className="input min-h-[36px] pl-9 text-label-md" placeholder="Search name or unit" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </Reveal>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        <Reveal className="flex flex-col gap-2 xl:col-span-4">
          <p className="px-1 text-label-sm text-muted">{list.length} conversation{list.length === 1 ? '' : 's'}</p>
          {list.length === 0 && <Empty icon={<Inbox className="h-6 w-6" />} title="Nothing matches" text="Try clearing a filter." />}
          <AnimatePresence initial={false}>
            {list.map((x) => {
              const sel = x.id === c.id;
              return (
                <motion.button layout key={x.id} type="button" onClick={() => select(x.id)}
                  initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }}
                  className={cn('relative flex flex-col gap-1.5 rounded-lg border bg-card p-3.5 text-left transition',
                    sel ? 'border-forest shadow-lift dark:border-lime' : 'border-line hover:border-line2')}>
                  {sel && <motion.span layoutId="conv-sel" className="absolute inset-y-3 left-0 w-1 rounded-r-full bg-lime" />}
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 text-label-md"><ChannelIcon channel={x.channel} className="h-3.5 w-3.5 shrink-0 text-muted" /><span className="truncate">{x.name} · {x.where.split(' · ')[1]}</span></span>
                    <Badge tone={urgencyTone[x.urgency]}>{x.urgency}</Badge>
                  </span>
                  <span className="truncate text-body-sm text-muted">{x.preview}</span>
                  <span className="flex items-center justify-between text-label-sm text-muted">
                    <span className="flex items-center gap-1.5"><span className={cn('h-1.5 w-1.5 rounded-full', { warn: 'bg-warn', bad: 'bg-bad', ok: 'bg-ok', info: 'bg-info', neutral: 'bg-line2', lime: 'bg-lime', dark: 'bg-forest' }[statusTone[x.status]])} />{x.status}</span>
                    <span className="num">{x.time} ago</span>
                  </span>
                </motion.button>
              );
            })}
          </AnimatePresence>
        </Reveal>

        <Reveal className="xl:col-span-8">
          <div ref={detailRef} className="scroll-mt-20">
            <AnimatePresence mode="wait">
              <motion.section key={c.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}
                aria-label="Conversation detail" className="card flex flex-col gap-5 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-headline-md">{c.name} · {c.where}</h2>
                      <Badge tone={urgencyTone[c.urgency]} dot>{c.urgency}</Badge>
                      <Badge tone={statusTone[c.status]}>{c.status}</Badge>
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-body-sm text-muted">
                      <span className="flex items-center gap-1"><ChannelIcon channel={c.channel} className="h-3.5 w-3.5" />{channelName(c.channel)}</span>· Intent: {c.intent}
                      {c.ticket && <span className="flex items-center gap-1">· <Ticket className="h-3.5 w-3.5" />#{c.ticket}</span>}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => { setHandling((h) => ({ ...h, [c.id]: !h[c.id] })); toast(handling[c.id] ? 'Handed back to the AI' : 'You’re handling this conversation'); }}
                      className={handling[c.id] ? 'btn-ghost' : 'btn-lime'}><Headphones className="h-4 w-4" />{handling[c.id] ? 'Hand back to AI' : 'Take over'}</button>
                  </div>
                </div>

                <div className={cn('grid gap-4', c.duration && c.channel === 'voice' ? 'md:grid-cols-2' : '')}>
                  <div className="rounded-md border border-line bg-sunken p-4">
                    <p className="mb-1 flex items-center gap-1.5 text-label-sm text-muted"><Sparkles className="h-3.5 w-3.5" /> AI summary</p>
                    <p className="text-body-sm leading-6">{c.summary}</p>
                  </div>
                  {c.duration && c.channel === 'voice' && <Recording duration={c.duration} />}
                </div>

                <Tracker department={c.department} step={c.step} />

                <div className="flex flex-col gap-3">
                  <h3 className="text-title-md">Transcript</h3>
                  <div className="flex flex-col gap-3 rounded-md border border-line bg-sunken p-4">
                    {[...c.lines.map((l) => ({ ...l, from: l.from as 'ai' | 'person' | 'you' })), ...(extra[c.id] ?? [])].map((l, i) => (
                      <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
                        className={cn('flex max-w-[85%] flex-col gap-1', l.from === 'person' ? 'self-start' : 'self-end items-end')}>
                        <span className="text-label-sm text-muted">{l.from === 'ai' ? 'UnitRally AI' : l.from === 'you' ? 'You' : c.name} · {l.at}</span>
                        <p className={cn('rounded-lg px-3.5 py-2.5 text-body-sm leading-5',
                          l.from === 'person' && 'rounded-tl-sm border border-line bg-card',
                          l.from === 'ai' && 'rounded-tr-sm bg-forest text-cream dark:bg-forest-900',
                          l.from === 'you' && 'rounded-tr-sm bg-lime text-forest')}>{l.text}</p>
                      </motion.div>
                    ))}
                  </div>
                  <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-2">
                    <label htmlFor="reply" className="sr-only">Reply</label>
                    <input id="reply" className="input" placeholder={`Reply to ${c.name.split(' ')[0]} on WhatsApp…`} value={draft} onChange={(e) => setDraft(e.target.value)} />
                    <button type="submit" className="btn-primary" disabled={!draft.trim()}><Send className="h-4 w-4" /> Send</button>
                  </form>
                </div>
              </motion.section>
            </AnimatePresence>
          </div>
        </Reveal>
      </div>
    </Page>
  );
}
