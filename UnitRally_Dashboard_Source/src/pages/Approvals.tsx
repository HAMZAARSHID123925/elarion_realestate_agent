import { motion } from 'framer-motion';
import { PartyPopper, Search, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { approvals } from '@/data/mock';
import { useStore } from '@/state/store';
import { ApprovalCard } from '@/components/overview/parts';
import { Badge, Page, PageHeader, Reveal, Segmented } from '@/components/ui';

export default function Approvals() {
  const { pendingCount, audit } = useStore();
  const [tab, setTab] = useState<'queue' | 'log'>('queue');
  const [q, setQ] = useState('');
  const rows = useMemo(() => audit.filter((r) => `${r.action} ${r.where} ${r.by}`.toLowerCase().includes(q.toLowerCase())), [audit, q]);

  return (
    <Page>
      <Reveal>
        <PageHeader title="Approvals" subtitle="Only the decisions the AI can’t make alone: emergencies, costs above your limit, payment plans and residents who ask for a person." />
      </Reveal>
      <Reveal className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Approvals view" value={tab} onChange={setTab}
          options={[{ value: 'queue', label: `Pending (${pendingCount})` }, { value: 'log', label: 'Audit log' }]} />
        <p className="flex items-center gap-1.5 text-label-sm text-muted"><ShieldCheck className="h-4 w-4" /> Every decision is saved with who, what and when.</p>
      </Reveal>

      {tab === 'queue' ? (
        <>
          {pendingCount === 0 && (
            <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}
              className="flex items-center gap-4 rounded-lg border border-forest bg-forest p-5 text-cream dark:border-lime/40">
              <PartyPopper className="h-8 w-8 text-lime" />
              <div>
                <p className="text-title-md">You’re all caught up</p>
                <p className="text-body-sm text-cream/70">The AI will ping you here, and on your phone, when something new needs a decision.</p>
              </div>
            </motion.div>
          )}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {approvals.map((a) => <Reveal key={a.id}><ApprovalCard a={a} full /></Reveal>)}
          </div>
        </>
      ) : (
        <Reveal className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
            <h2 className="text-headline-md">Audit log</h2>
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <label htmlFor="audit-q" className="sr-only">Search the audit log</label>
              <input id="audit-q" className="input pl-9" placeholder="Search actions, units, people…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          <div className="scroll-x">
            <table className="w-full min-w-[720px] text-left">
              <thead className="bg-sunken text-label-md text-muted">
                <tr><th className="px-4 py-3">Action</th><th className="px-4 py-3">Unit</th><th className="px-4 py-3">Decision</th><th className="px-4 py-3">By</th><th className="px-4 py-3">When</th></tr>
              </thead>
              <tbody className="divide-y divide-line text-body-sm">
                {rows.map((r) => (
                  <motion.tr key={r.id} layout initial={{ opacity: 0, backgroundColor: 'rgba(210,251,59,0.35)' }} animate={{ opacity: 1, backgroundColor: 'rgba(210,251,59,0)' }} transition={{ duration: 1.2 }}>
                    <td className="px-4 py-3">{r.action}{r.note && <span className="block text-label-sm text-muted">Note: {r.note}</span>}</td>
                    <td className="px-4 py-3 text-muted">{r.where}</td>
                    <td className="px-4 py-3"><Badge tone={r.result === 'approved' ? 'ok' : 'neutral'} dot>{r.result === 'approved' ? 'Approved' : 'Rejected'}</Badge></td>
                    <td className="px-4 py-3">{r.by}</td>
                    <td className="px-4 py-3 text-muted num">{r.time}</td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        </Reveal>
      )}
    </Page>
  );
}
