import { AnimatePresence, motion } from 'framer-motion';
import { CornerDownLeft, Info, Search, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ask, sourcesLabel, suggestions, type AskAnswer } from '@/lib/ask';
import { apiGet } from '@/lib/api/client';
import { useApi } from '@/lib/api/useApi';
import { liveFeatures } from '@/lib/features';
import { useStore } from '@/state/store';
import { allItems } from './nav';

type Company = { company_id: string; name: string; documents: number };

/** Types the answer out quickly so it feels like the agent is responding. */
function useTyped(text: string, speed = 9) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    if (!text) return;
    const id = setInterval(() => setN((v) => { if (v >= text.length) { clearInterval(id); return v; } return v + 3; }), speed);
    return () => clearInterval(id);
  }, [text, speed]);
  return text.slice(0, n);
}

function AnswerCard({ a, company, onClose }: { a: AskAnswer; company: string; onClose: () => void }) {
  const typed = useTyped(a.text);
  const done = typed.length >= a.text.length;
  return (
    <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
      className="flex gap-3 rounded-md border border-line bg-sunken p-4" aria-live="polite" data-testid="ask-answer">
      <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-forest text-lime"><Sparkles className="h-4 w-4" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-label-sm text-muted">You asked, as a {company} tenant: “{a.q}”</p>
        <p className="mt-1 whitespace-pre-line text-body-md leading-6">{typed}{!done && <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-ink" />}</p>
        {done && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-3 flex flex-col gap-1">
            <span className="text-label-sm text-muted" data-testid="ask-sources">Based on: {sourcesLabel(a)}</span>
            {a.would_hand_off && (
              <span className="inline-flex items-center gap-1.5 text-label-sm text-warn" data-testid="ask-handoff">
                <Info className="h-3.5 w-3.5" /> A tenant asking this would be handed to your team.
              </span>
            )}
          </motion.div>
        )}
      </div>
      <button type="button" onClick={onClose} aria-label="Dismiss answer" className="btn-quiet h-8 min-h-0 w-8 px-0"><X className="h-4 w-4" /></button>
    </motion.div>
  );
}

/** The inline "Ask UnitRally" bar (used on the Overview and inside the command palette). */
export function AskPanel({ autoFocus, compact }: { autoFocus?: boolean; onNavigate?: () => void; compact?: boolean }) {
  const enabled = liveFeatures.ask;
  const [text, setText] = useState('');
  const [answer, setAnswer] = useState<AskAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const [company, setCompany] = useState(() => localStorage.getItem('ask-company') ?? '');
  const inputRef = useRef<HTMLInputElement>(null);
  const cos = useApi(() => (enabled ? apiGet<{ companies: Company[] }>('/api/v1/knowledge/companies') : Promise.resolve({ companies: [] })));
  const companies = cos.data?.companies ?? [];
  useEffect(() => { if (autoFocus) setTimeout(() => inputRef.current?.focus(), 40); }, [autoFocus]);
  useEffect(() => {
    if (companies.length && !companies.some((c) => c.company_id === company)) {
      const best = companies.find((c) => c.documents > 0) ?? companies[0];
      setCompany(best.company_id);
    }
  }, [companies, company]);
  const companyName = companies.find((c) => c.company_id === company)?.name ?? company;

  const pick = (id: string) => { setCompany(id); localStorage.setItem('ask-company', id); setAnswer(null); setError(null); };

  const run = async (q: string) => {
    if (!enabled || !q.trim() || !company || thinking) return;
    setText(q);
    setError(null);
    setThinking(true);
    // keep the property search going while it's for the same company
    const context = answer && answer.company_id === company ? answer.context : null;
    try {
      setAnswer(await ask(q, company, context));
      setText('');
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^Backend returned \d+: /, '') : 'The assistant could not answer.');
    } finally {
      setThinking(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={(e) => { e.preventDefault(); void run(text); }}
        className="group relative flex items-center gap-3 rounded-md border-[1.5px] border-line bg-card px-3 transition focus-within:border-forest focus-within:shadow-[0_0_0_4px_rgb(210_251_59_/_0.35)] dark:focus-within:border-lime">
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-lime text-forest"><Sparkles className="h-4 w-4" /></span>
        <label htmlFor={compact ? 'ask-palette' : 'ask-inline'} className="sr-only">Ask UnitRally</label>
        <input id={compact ? 'ask-palette' : 'ask-inline'} ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off"
          disabled={!enabled}
          placeholder={enabled ? 'Ask what a tenant would ask… e.g. How much is the pet deposit?' : 'Ask UnitRally: coming soon'}
          className="min-h-[52px] min-w-0 flex-1 bg-transparent text-body-md text-ink placeholder:text-muted focus:outline-none disabled:cursor-not-allowed [&:focus-visible]:outline-none" />
        {!compact && enabled && <kbd className="hidden rounded border border-line bg-sunken px-1.5 py-0.5 text-label-sm text-muted sm:inline">Ctrl K</kbd>}
        <button type="submit" disabled={!enabled || !company || thinking} className="btn-primary min-h-[38px] disabled:cursor-not-allowed disabled:opacity-50">{thinking ? <span className="typing text-on-primary"><i /><i /><i /></span> : <>Ask <CornerDownLeft className="h-3.5 w-3.5 opacity-70" /></>}</button>
      </form>
      {!enabled && (
        <p data-testid="ask-coming-soon" className="text-label-sm text-muted">
          Coming soon: Ask will answer from your own property data once it’s connected to the UnitRally agent.
        </p>
      )}
      {enabled && <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-label-sm text-muted">Answer as a tenant of
          <select value={company} onChange={(e) => pick(e.target.value)} className="rounded border border-line bg-card px-2 py-1 text-label-md text-ink" aria-label="Company">
            {companies.map((c) => <option key={c.company_id} value={c.company_id}>{c.name}</option>)}
          </select>
        </label>
        {cos.status === 'error' && <span className="text-label-sm text-bad">Couldn’t load companies: {cos.error}</span>}
        <span className="text-label-sm text-muted">Try:</span>
        {suggestions.map((s) => (
          <button key={s} type="button" onClick={() => void run(s)} disabled={!company || thinking}
            className="rounded-full border border-line bg-card px-3 py-1.5 text-label-md text-ink transition hover:-translate-y-px hover:border-forest hover:bg-lime/30 disabled:opacity-50 dark:hover:border-lime dark:hover:bg-lime/10">
            {s}
          </button>
        ))}
      </div>}
      {error && <p className="text-label-sm text-bad" role="alert" data-testid="ask-error">{error}</p>}
      <AnimatePresence mode="wait">
        {answer && <AnswerCard key={answer.q + answer.text} a={answer} company={companyName} onClose={() => setAnswer(null)} />}
      </AnimatePresence>
    </div>
  );
}

/** Ctrl/Cmd + K command palette: ask the agent or jump to any page. */
export function CommandPalette() {
  const { askOpen, setAskOpen } = useStore();
  const navigate = useNavigate();
  const [filter, setFilter] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setAskOpen(!askOpen); }
      if (e.key === 'Escape' && askOpen) setAskOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [askOpen, setAskOpen]);

  const pages = useMemo(() => allItems.filter((i) => i.label.toLowerCase().includes(filter.toLowerCase())), [filter]);

  return (
    <AnimatePresence>
      {askOpen && (
        <motion.div className="fixed inset-0 z-[70] flex items-start justify-center bg-forest-900/50 p-3 pt-[8vh] backdrop-blur-sm sm:p-6 sm:pt-[12vh]"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && setAskOpen(false)}>
          <motion.div role="dialog" aria-modal="true" aria-label="Ask UnitRally"
            initial={{ opacity: 0, y: -12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }} className="card w-full max-w-2xl p-4 shadow-lift">
            <AskPanel autoFocus compact onNavigate={() => setAskOpen(false)} />
            <div className="mt-4 border-t border-line pt-3">
              <div className="mb-2 flex items-center gap-2">
                <Search className="h-3.5 w-3.5 text-muted" />
                <label htmlFor="jump" className="sr-only">Filter pages</label>
                <input id="jump" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Jump to a page…"
                  className="w-full bg-transparent text-label-md text-ink placeholder:text-muted focus:outline-none" />
              </div>
              <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                {pages.map((p) => (
                  <button key={p.to} type="button" onClick={() => { navigate(p.to); setAskOpen(false); }}
                    className="flex items-center gap-2 rounded px-2.5 py-2 text-left text-label-md text-ink transition hover:bg-sunken">
                    <p.icon className="h-4 w-4 text-muted" /> {p.label}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
