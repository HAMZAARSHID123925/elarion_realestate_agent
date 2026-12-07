import { AnimatePresence, motion } from 'framer-motion';
import { FileText, Plus, Upload, Volume2, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { knowledgeBase, manager, recentQuotes, workflowToggles } from '@/data/mock';
import { cn } from '@/lib/utils';
import { Badge, Page, PageHeader, Reveal, Toggle } from '@/components/ui';

interface Rules {
  flows: Record<string, boolean>;
  cost: number; confidence: number; words: string[];
  greeting: string; voice: string; open: string; close: string;
}
const initial: Rules = {
  flows: Object.fromEntries(workflowToggles.map((w) => [w.id, w.on])),
  cost: 500, confidence: 85, words: ['flood', 'gas smell', 'fire', 'active leak', 'no heat', 'lockout', 'sparks'],
  greeting: `Thanks for calling ${manager.company}. This is your virtual assistant. How can I help you today?`,
  voice: 'Ava (warm)', open: '9:00 AM', close: '6:00 PM',
};
const hours = ['7:00 AM', '8:00 AM', '9:00 AM', '10:00 AM', '4:00 PM', '5:00 PM', '6:00 PM', '7:00 PM', '8:00 PM'];

function Slider({ id, value, min, max, step, onChange, format }: { id: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format: (v: number) => string }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="flex items-center gap-3">
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))}
        className="h-2 flex-1 cursor-pointer appearance-none rounded-full accent-forest dark:accent-lime"
        style={{ background: `linear-gradient(to right, #D2FB3B 0%, #D2FB3B ${pct}%, rgb(var(--line)) ${pct}%)` }} />
      <span className="w-16 rounded-md border border-line bg-card py-1 text-center text-label-md num">{format(value)}</span>
    </div>
  );
}

export default function Automations() {
  const [saved, setSaved] = useState<Rules>(initial);
  const [r, setR] = useState<Rules>(initial);
  const [word, setWord] = useState('');
  const [files, setFiles] = useState(knowledgeBase);
  const [learning, setLearning] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(r) !== JSON.stringify(saved);
  const needApproval = useMemo(() => recentQuotes.filter((q) => q > r.cost).length, [r.cost]);

  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setR((x) => ({ ...x, [k]: v }));
  const addWord = () => { const w = word.trim().toLowerCase(); if (w && !r.words.includes(w)) set('words', [...r.words, w]); setWord(''); };
  const speak = () => {
    try {
      const u = new SpeechSynthesisUtterance(r.greeting);
      u.rate = 1; u.pitch = r.voice.startsWith('Leo') ? 0.8 : 1.1;
      window.speechSynthesis.cancel(); window.speechSynthesis.speak(u);
    } catch { toast('Voice preview is not available in this browser'); }
  };
  const upload = (f: File) => {
    setLearning(f.name);
    setTimeout(() => {
      setFiles((x) => [{ id: `kb-${Date.now()}`, name: f.name, size: `${Math.max(1, Math.round(f.size / 1024))} KB`, updated: 'Just now' }, ...x]);
      setLearning(null);
      toast.success(`The AI learned “${f.name}”`);
    }, 1800);
  };

  return (
    <Page className="pb-20">
      <Reveal><PageHeader title="Automations" subtitle="Choose what the AI handles on its own, and when it must ask you first." /></Reveal>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Reveal className="card flex flex-col gap-3 p-5">
          <h2 className="text-headline-md">Workflows</h2>
          {workflowToggles.map((w) => {
            const on = r.flows[w.id];
            return (
              <div key={w.id} className={cn('flex items-center justify-between gap-4 rounded-md border p-3.5 transition', on ? 'border-line bg-sunken' : 'border-dashed border-line2 opacity-70')}>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-title-md">{w.name} {on ? <Badge tone="ok" dot>On</Badge> : <Badge>Paused</Badge>}</p>
                  <p className="text-body-sm text-muted">{w.desc}</p>
                  <p className="mt-0.5 text-label-sm text-muted num">{w.runs} runs this month</p>
                </div>
                <Toggle on={on} label={w.name} onChange={(v) => set('flows', { ...r.flows, [w.id]: v })} />
              </div>
            );
          })}
        </Reveal>

        <Reveal className="card flex flex-col gap-5 p-5">
          <h2 className="text-headline-md">When to ask you first</h2>
          <div>
            <label htmlFor="cost" className="text-title-md">Repairs above this cost</label>
            <p className="mb-2 text-body-sm text-muted">Cheaper jobs are booked automatically with your preferred vendors.</p>
            <Slider id="cost" value={r.cost} min={100} max={1000} step={50} onChange={(v) => set('cost', v)} format={(v) => `$${v}`} />
            <motion.p key={needApproval} initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} className="mt-2 rounded-md bg-sunken px-3 py-2 text-body-sm">
              With this limit, <b className="num">{needApproval} of the last {recentQuotes.length}</b> repair quotes would have needed your OK.
            </motion.p>
          </div>
          <div>
            <label htmlFor="conf" className="text-title-md">Minimum AI confidence</label>
            <p className="mb-2 text-body-sm text-muted">Below this, the AI hands the conversation to a person.</p>
            <Slider id="conf" value={r.confidence} min={60} max={99} step={1} onChange={(v) => set('confidence', v)} format={(v) => `${v}%`} />
          </div>
          <div>
            <label htmlFor="word" className="text-title-md">Emergency words</label>
            <p className="mb-2 text-body-sm text-muted">If a resident says any of these, the AI treats it as an emergency and alerts you at once.</p>
            <div className="flex flex-wrap gap-1.5">
              <AnimatePresence>
                {r.words.map((w) => (
                  <motion.span key={w} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
                    className="inline-flex items-center gap-1 rounded-full border border-bad/30 bg-bad-soft py-1 pl-3 pr-1 text-label-md text-bad-ink">
                    {w}
                    <button type="button" aria-label={`Remove ${w}`} onClick={() => set('words', r.words.filter((x) => x !== w))} className="rounded-full p-0.5 hover:bg-bad/15"><X className="h-3 w-3" /></button>
                  </motion.span>
                ))}
              </AnimatePresence>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); addWord(); }} className="mt-2 flex gap-2">
              <input id="word" className="input" placeholder="Add a word or phrase" value={word} onChange={(e) => setWord(e.target.value)} />
              <button type="submit" className="btn-ghost"><Plus className="h-4 w-4" /> Add</button>
            </form>
          </div>
        </Reveal>

        <Reveal className="card flex flex-col gap-4 p-5">
          <h2 className="text-headline-md">Voice and greeting</h2>
          <div>
            <label htmlFor="greet" className="label">What the AI says when it answers</label>
            <textarea id="greet" rows={3} className="input mt-1 py-2 leading-6" value={r.greeting} onChange={(e) => set('greeting', e.target.value)} />
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[180px] flex-1">
              <label htmlFor="voice" className="label">Voice</label>
              <select id="voice" className="input mt-1" value={r.voice} onChange={(e) => set('voice', e.target.value)}>
                {['Ava (warm)', 'Leo (calm)', 'Maya (energetic)'].map((v) => <option key={v}>{v}</option>)}
              </select>
            </div>
            <button type="button" className="btn-lime" onClick={speak}><Volume2 className="h-4 w-4" /> Hear it</button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="open" className="label">Office opens</label>
              <select id="open" className="input mt-1" value={r.open} onChange={(e) => set('open', e.target.value)}>{hours.slice(0, 4).map((h) => <option key={h}>{h}</option>)}</select></div>
            <div><label htmlFor="close" className="label">Office closes</label>
              <select id="close" className="input mt-1" value={r.close} onChange={(e) => set('close', e.target.value)}>{hours.slice(4).map((h) => <option key={h}>{h}</option>)}</select></div>
          </div>
          <p className="rounded-md bg-sunken px-3 py-2 text-body-sm text-muted">Outside {r.open} to {r.close}, the AI answers every call and message on its own.</p>
        </Reveal>

        <Reveal className="card flex flex-col gap-3 p-5">
          <div className="flex items-center justify-between gap-3">
            <div><h2 className="text-headline-md">Knowledge base</h2><p className="text-body-sm text-muted">Policies and FAQs the AI uses to answer residents.</p></div>
            <button type="button" className="btn-ghost" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" /> Upload</button>
            <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.txt" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }} />
          </div>
          <AnimatePresence>
            {learning && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                <div className="rounded-md border border-lime bg-lime/15 p-3 text-body-sm">
                  Learning <b>{learning}</b>…
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-card"><motion.div className="h-full bg-forest dark:bg-lime" initial={{ width: '5%' }} animate={{ width: '100%' }} transition={{ duration: 1.7 }} /></div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <ul className="flex flex-col gap-2">
            {files.map((f) => (
              <motion.li key={f.id} layout initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-3 rounded-md border border-line bg-sunken p-3">
                <FileText className="h-4 w-4 text-muted" />
                <span className="min-w-0 flex-1 truncate text-label-md">{f.name}</span>
                <span className="text-label-sm text-muted">{f.size} · {f.updated}</span>
              </motion.li>
            ))}
          </ul>
        </Reveal>
      </div>

      <AnimatePresence>
        {dirty && (
          <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className="fixed inset-x-3 bottom-[74px] z-40 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-lg bg-forest px-4 py-3 text-cream shadow-lift lg:bottom-6">
            <span className="text-label-md">You have unsaved changes</span>
            <div className="flex gap-2">
              <button type="button" className="btn min-h-[36px] text-cream/80 hover:bg-white/10" onClick={() => setR(saved)}>Discard</button>
              <button type="button" className="btn-lime min-h-[36px]" onClick={() => { setSaved(r); toast.success('Automation rules saved. The AI is using them now.'); }}>Save changes</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Page>
  );
}
