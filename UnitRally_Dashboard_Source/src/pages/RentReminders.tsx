import { AnimatePresence, motion } from 'framer-motion';
import { BellRing, CalendarCheck, HandCoins, Info, Minus, Plus, Send, UserX } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { manager, properties, reminderSummary, reminders as seed, type ReplyStatus } from '@/data/mock';
import { cn, money } from '@/lib/utils';
import { Badge, ChannelIcon, CountUp, Page, PageHeader, Reveal, channelName, type Tone } from '@/components/ui';

const replyTone: Record<ReplyStatus, Tone> = { Paid: 'ok', 'Promised a date': 'lime', 'Payment plan': 'warn', Disputed: 'bad', 'No reply': 'neutral' };
const filters: ('All' | ReplyStatus)[] = ['All', 'No reply', 'Promised a date', 'Payment plan', 'Disputed', 'Paid'];

function Stepper({ label, value, onChange, suffix }: { label: string; value: number; onChange: (v: number) => void; suffix: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-card px-3 py-2">
      <span className="text-body-sm">{label}</span>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={`Decrease ${label}`} className="btn-quiet h-8 min-h-0 w-8 px-0" onClick={() => onChange(Math.max(1, value - 1))}><Minus className="h-3.5 w-3.5" /></button>
        <span className="w-16 text-center text-label-md num">{suffix} {value}</span>
        <button type="button" aria-label={`Increase ${label}`} className="btn-quiet h-8 min-h-0 w-8 px-0" onClick={() => onChange(Math.min(15, value + 1))}><Plus className="h-3.5 w-3.5" /></button>
      </div>
    </div>
  );
}

export default function RentReminders() {
  const [rows, setRows] = useState(seed);
  const [filter, setFilter] = useState<(typeof filters)[number]>('All');
  const [sel, setSel] = useState(seed[3].id);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const [wa, setWa] = useState(3);
  const [voice, setVoice] = useState(5);
  const shown = useMemo(() => rows.filter((r) => filter === 'All' || r.reply === filter), [rows, filter]);
  const r = rows.find((x) => x.id === sel) ?? rows[0];
  const pName = properties.find((p) => p.id === r.property)!.name;
  const noReply = rows.filter((x) => x.reply === 'No reply');

  const batch = () => {
    setSending(true); setProgress(0);
    let p = 0;
    const id = setInterval(() => {
      p += 10; setProgress(p);
      if (p >= 100) {
        clearInterval(id); setSending(false);
        setRows((rs) => rs.map((x) => (x.reply === 'No reply' ? { ...x, last: 'Just now', detail: 'Follow-up sent' } : x)));
        toast.success(`Follow-ups sent to ${noReply.length} residents on WhatsApp`);
      }
    }, 140);
  };
  const nudge = (id: string) => {
    setRows((rs) => rs.map((x) => (x.id === id ? { ...x, last: 'Just now', detail: 'Nudge sent' } : x)));
    toast.success('Reminder sent on WhatsApp');
  };

  const stats = [
    { icon: BellRing, label: 'Reminded this month', value: reminderSummary.reminded, note: 'Voice and WhatsApp', tone: 'neutral' as Tone },
    { icon: CalendarCheck, label: 'Promised a date', value: reminderSummary.promised, note: '55% of outreach', tone: 'lime' as Tone },
    { icon: HandCoins, label: 'Payment plan requests', value: reminderSummary.plans, note: 'Sent to Approvals', tone: 'warn' as Tone },
    { icon: UserX, label: 'No reply or disputed', value: reminderSummary.noReply, note: 'Follow-up queued', tone: 'bad' as Tone },
  ];

  return (
    <Page>
      <Reveal>
        <PageHeader title="Rent reminders" subtitle={<span className="flex items-center gap-1.5"><Info className="h-3.5 w-3.5" />December run on voice and WhatsApp. Payments stay in your property management software.</span>}
          actions={<button type="button" className="btn-primary" onClick={batch} disabled={sending || noReply.length === 0}><Send className="h-4 w-4" />{sending ? 'Sending…' : `Send follow-ups (${noReply.length})`}</button>} />
      </Reveal>
      <AnimatePresence>
        {sending && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="h-2 overflow-hidden rounded-full bg-sunken"><motion.div className="h-full rounded-full bg-lime" animate={{ width: `${progress}%` }} /></div>
          </motion.div>
        )}
      </AnimatePresence>

      <Reveal className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="card flex flex-col gap-2 p-4">
            <span className="flex items-center gap-2 text-body-sm text-muted"><s.icon className="h-4 w-4" />{s.label}</span>
            <span className="font-display text-[30px] font-bold leading-none"><CountUp value={s.value} /></span>
            <Badge tone={s.tone} className="self-start">{s.note}</Badge>
          </div>
        ))}
      </Reveal>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        <Reveal className="card overflow-hidden xl:col-span-8">
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-4">
            <h2 className="mr-auto text-headline-md">December run</h2>
            {filters.map((f) => (
              <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
                className={cn('rounded-full border px-3 py-1 text-label-md transition', filter === f ? 'border-forest bg-forest text-cream dark:border-lime dark:bg-lime dark:text-forest' : 'border-line text-muted hover:text-ink')}>
                {f}
              </button>
            ))}
          </div>
          <div className="scroll-x">
            <table className="w-full min-w-[680px] text-left">
              <thead className="bg-sunken text-label-md text-muted">
                <tr><th className="px-4 py-3">Resident</th><th className="px-4 py-3">Channel</th><th className="px-4 py-3">Reply</th><th className="px-4 py-3">Last contact</th><th className="px-4 py-3"><span className="sr-only">Action</span></th></tr>
              </thead>
              <tbody className="divide-y divide-line text-body-sm">
                <AnimatePresence initial={false}>
                  {shown.map((x) => (
                    <motion.tr key={x.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSel(x.id)}
                      className={cn('cursor-pointer transition-colors', sel === x.id ? 'bg-lime/15' : 'hover:bg-sunken')}>
                      <td className="px-4 py-3"><p className="text-label-md">{x.name}</p><p className="text-muted">{properties.find((p) => p.id === x.property)!.short} · {x.unit} · {money(x.amount)}</p></td>
                      <td className="px-4 py-3"><span className="flex items-center gap-1.5"><ChannelIcon channel={x.channel} className="h-3.5 w-3.5 text-muted" />{channelName(x.channel)}</span></td>
                      <td className="px-4 py-3"><Badge tone={replyTone[x.reply]}>{x.reply}</Badge><p className="mt-0.5 text-label-sm text-muted">{x.detail}</p></td>
                      <td className="px-4 py-3 text-muted num">{x.last}</td>
                      <td className="px-4 py-3 text-right">
                        {x.reply !== 'Paid' && <button type="button" className="btn-ghost min-h-[32px] px-3" onClick={(e) => { e.stopPropagation(); nudge(x.id); }}>Nudge</button>}
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        </Reveal>

        <div className="flex flex-col gap-4 xl:col-span-4">
          <Reveal className="on-dark rounded-lg bg-forest p-5 text-cream dark:bg-forest-900">
            <p className="text-label-sm text-lime">WhatsApp preview · {r.name}</p>
            <AnimatePresence mode="wait">
              <motion.div key={r.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
                className="mt-3 rounded-lg rounded-tl-sm bg-white/[0.08] p-3.5 text-body-sm leading-6">
                Hi {r.name.split(' ')[0]}, a friendly reminder from {manager.company} that December rent of <b>{money(r.amount)}</b> for {pName} {r.unit} is due.
                Reply here if you’d like a callback or a payment plan.
              </motion.div>
            </AnimatePresence>
            <p className="mt-2 text-label-sm text-cream/50">Click any row to preview its message.</p>
          </Reveal>
          <Reveal className="card flex flex-col gap-2 p-5">
            <h2 className="text-headline-md">Reminder timing</h2>
            <p className="text-body-sm text-muted">Days after the due date. Voice calls only between 10 AM and 6 PM.</p>
            <Stepper label="WhatsApp reminder" value={wa} onChange={setWa} suffix="Day" />
            <Stepper label="Voice follow-up" value={voice} onChange={setVoice} suffix="Day" />
          </Reveal>
        </div>
      </div>
    </Page>
  );
}
