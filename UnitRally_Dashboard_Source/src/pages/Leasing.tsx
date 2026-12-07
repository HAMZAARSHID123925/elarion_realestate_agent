import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, BedDouble, CalendarDays, Moon, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { leadStages, properties, units, viewings, type LeadStage } from '@/data/mock';
import { cn, money } from '@/lib/utils';
import { useStore } from '@/state/store';
import { Badge, ChannelIcon, Page, PageHeader, Reveal, channelName } from '@/components/ui';

export default function Leasing() {
  const { leads, moveLead } = useStore();
  const [over, setOver] = useState<LeadStage | null>(null);
  const vacant = units.filter((u) => u.status === 'vacant');
  const afterHours = leads.filter((l) => l.afterHours).length;

  return (
    <Page>
      <Reveal>
        <PageHeader title="Leasing" subtitle="Leads from calls and WhatsApp, including the ones that come in at night. Drag a lead to move it along." />
      </Reveal>
      <Reveal className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { icon: Sparkles, label: 'Inquiries this week', value: '47' },
          { icon: Moon, label: 'Came in after hours', value: '64%' },
          { icon: CalendarDays, label: 'Viewings booked', value: '19' },
          { icon: BedDouble, label: 'Units available', value: String(vacant.length) },
        ].map((s) => (
          <div key={s.label} className="card flex items-center gap-3 p-4">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-lime text-forest"><s.icon className="h-5 w-5" /></span>
            <div><p className="text-label-sm text-muted">{s.label}</p><p className="font-display text-[24px] font-bold leading-tight num">{s.value}</p></div>
          </div>
        ))}
      </Reveal>

      <Reveal className="scroll-x -mx-4 px-4 pb-2 sm:mx-0 sm:px-0">
        <div className="grid min-w-[920px] grid-cols-4 items-start gap-3">
          {leadStages.map((s) => {
            const col = leads.filter((l) => l.stage === s);
            return (
              <div key={s} onDragOver={(e) => { e.preventDefault(); setOver(s); }} onDragLeave={() => setOver(null)}
                onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData('text/plain'); const l = leads.find((x) => x.id === id); if (l && l.stage !== s) moveLead(id, s); }}
                className={cn('flex min-h-[260px] flex-col gap-2.5 rounded-lg border p-2.5 transition-colors', over === s ? 'border-forest bg-lime/20 dark:border-lime dark:bg-lime/10' : 'border-line bg-sunken')}>
                <div className="flex items-center justify-between px-1 pt-1">
                  <h2 className="text-title-md">{s}</h2>
                  <span className="rounded-full bg-card px-2 py-0.5 text-label-sm text-muted num">{col.length}</span>
                </div>
                <AnimatePresence>
                  {col.map((l) => (
                    <motion.div key={l.id} layout layoutId={l.id} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
                      <div draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', l.id)}
                        className="cursor-grab rounded-md border border-line bg-card p-3 shadow-card transition hover:-translate-y-0.5 hover:shadow-lift active:cursor-grabbing">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-label-md">{l.name}</span>
                          {l.afterHours && <Badge tone="dark"><Moon className="h-3 w-3" /> After hours</Badge>}
                        </div>
                        <p className="mt-1 flex items-center gap-1.5 text-body-sm text-muted"><ChannelIcon channel={l.channel} className="h-3.5 w-3.5" />{channelName(l.channel)} · {l.want}</p>
                        {l.when && <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-lime px-2 py-0.5 text-label-sm text-forest"><CalendarDays className="h-3 w-3" />{l.when}</p>}
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
                {col.length === 0 && <p className="rounded-md border border-dashed border-line2 p-4 text-center text-label-sm text-muted">Drop a lead here</p>}
              </div>
            );
          })}
        </div>
      </Reveal>
      <p className="-mt-3 text-label-sm text-muted">{afterHours} of {leads.length} active leads came in after office hours and were answered by the AI.</p>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Reveal className="on-dark rounded-lg bg-forest p-5 text-cream dark:bg-forest-900">
          <h2 className="text-headline-md text-cream">Upcoming viewings</h2>
          <ul className="mt-4 flex flex-col gap-2.5">
            {viewings.map((v) => (
              <li key={v.id} className="flex items-center gap-4 rounded-md border border-white/10 bg-white/[0.04] p-3 transition hover:border-lime/40">
                <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-md bg-lime text-forest">
                  <span className="text-label-sm uppercase">{v.day}</span><span className="font-display text-[18px] font-bold leading-none">{v.date.split(' ')[1]}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-title-md">{v.unit}</p>
                  <p className="text-body-sm text-cream/60">{v.who} · booked by {v.by}</p>
                </div>
                <span className="rounded-full border border-lime/40 px-2.5 py-1 text-label-sm text-lime num">{v.time}</span>
              </li>
            ))}
          </ul>
        </Reveal>
        <Reveal className="card p-5">
          <h2 className="text-headline-md">Units the AI is offering</h2>
          <ul className="mt-4 flex flex-col gap-2.5">
            {vacant.map((u) => {
              const p = properties.find((x) => x.id === u.property)!;
              return (
                <li key={u.id} className="flex items-center gap-4 rounded-md border border-line bg-sunken p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-title-md">{p.name} · {u.label}</p>
                    <p className="text-body-sm text-muted">{u.beds} bed · floor {u.floor} · {u.activity}</p>
                  </div>
                  <span className="text-label-md num">{money(u.rent)}/mo</span>
                  <Link to={`/properties?b=${u.property}&u=${u.label}`} className="btn-ghost min-h-[34px] px-3" aria-label={`See ${p.name} ${u.label} in 3D`}>3D <ArrowRight className="h-3.5 w-3.5" /></Link>
                </li>
              );
            })}
          </ul>
        </Reveal>
      </div>
    </Page>
  );
}
