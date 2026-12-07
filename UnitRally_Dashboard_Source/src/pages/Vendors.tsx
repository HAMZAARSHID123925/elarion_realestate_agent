import { AnimatePresence, motion } from 'framer-motion';
import { Phone, Plus, Search, Star, Timer, Wrench } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { vendors as seed, type Vendor } from '@/data/mock';
import { cn } from '@/lib/utils';
import { Badge, Modal, Page, PageHeader, Reveal, Segmented } from '@/components/ui';

export default function Vendors() {
  const [list, setList] = useState<Vendor[]>(seed);
  const [q, setQ] = useState('');
  const [view, setView] = useState<'all' | 'preferred'>('all');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', trade: 'Plumbing', area: 'All properties', phone: '' });
  const shown = useMemo(() => list.filter((v) => (view === 'all' || v.preferred) && `${v.name} ${v.trade} ${v.area}`.toLowerCase().includes(q.toLowerCase())), [list, q, view]);
  const maxResp = Math.max(...list.map((v) => v.responseMin));

  const togglePref = (id: string) => setList((l) => l.map((v) => {
    if (v.id !== id) return v;
    toast.success(v.preferred ? `${v.name} is no longer preferred` : `${v.name} is now a preferred vendor`);
    return { ...v, preferred: !v.preferred };
  }));
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setList((l) => [{ id: `vd-${Date.now()}`, name: form.name.trim(), trade: form.trade, area: form.area, phone: form.phone || '—', preferred: false, jobs: 0, responseMin: 60, rating: 0 }, ...l]);
    toast.success(`${form.name} added. The AI can now match them to ${form.trade.toLowerCase()} jobs.`);
    setForm({ name: '', trade: 'Plumbing', area: 'All properties', phone: '' });
    setOpen(false);
  };

  return (
    <Page>
      <Reveal>
        <PageHeader title="Vendors" subtitle="The contractors the AI picks from when it matches a job. Preferred vendors are tried first."
          actions={<button type="button" className="btn-primary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Add vendor</button>} />
      </Reveal>
      <Reveal className="flex flex-wrap items-center gap-3">
        <Segmented label="Vendor filter" size="sm" value={view} onChange={setView} options={[{ value: 'all', label: `All (${list.length})` }, { value: 'preferred', label: `Preferred (${list.filter((v) => v.preferred).length})` }]} />
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <label htmlFor="v-q" className="sr-only">Search vendors</label>
          <input id="v-q" className="input pl-9" placeholder="Search name or trade" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </Reveal>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <AnimatePresence>
          {shown.map((v) => (
            <motion.article key={v.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }}
              className={cn('card flex flex-col gap-4 p-5 transition hover:-translate-y-0.5 hover:shadow-lift', v.preferred && 'border-forest/40 dark:border-lime/40')}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-md bg-sunken"><Wrench className="h-5 w-5" /></span>
                  <div>
                    <h2 className="text-title-md">{v.name}</h2>
                    <p className="text-body-sm text-muted">{v.trade} · {v.area}</p>
                  </div>
                </div>
                <button type="button" onClick={() => togglePref(v.id)} aria-pressed={v.preferred} aria-label={v.preferred ? `Remove ${v.name} from preferred` : `Mark ${v.name} as preferred`}
                  className="btn-quiet h-9 min-h-0 w-9 px-0">
                  <motion.span key={String(v.preferred)} initial={{ scale: 0.5, rotate: -30 }} animate={{ scale: 1, rotate: 0 }}>
                    <Star className={cn('h-5 w-5', v.preferred ? 'fill-lime text-forest dark:text-lime' : 'text-muted')} />
                  </motion.span>
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-md bg-sunken p-2"><p className="text-label-sm text-muted">Jobs</p><p className="text-title-md num">{v.jobs}</p></div>
                <div className="rounded-md bg-sunken p-2"><p className="text-label-sm text-muted">Rating</p><p className="text-title-md num">{v.rating ? v.rating.toFixed(1) : 'New'}</p></div>
                <div className="rounded-md bg-sunken p-2"><p className="text-label-sm text-muted">Response</p><p className="text-title-md num">{v.responseMin < 60 ? `${v.responseMin}m` : `${(v.responseMin / 60).toFixed(1)}h`}</p></div>
              </div>
              <div>
                <p className="mb-1 flex items-center justify-between text-label-sm text-muted"><span className="flex items-center gap-1"><Timer className="h-3 w-3" /> Average response</span>{v.preferred && <Badge tone="lime">Preferred</Badge>}</p>
                <div className="h-1.5 overflow-hidden rounded-full bg-sunken">
                  <motion.div className="h-full rounded-full bg-forest dark:bg-lime" initial={{ width: 0 }} animate={{ width: `${100 - (v.responseMin / maxResp) * 80}%` }} transition={{ duration: 0.8 }} />
                </div>
              </div>
              <a href={`tel:${v.phone.replace(/[^\d+]/g, '')}`} className="flex items-center gap-1.5 text-label-md text-muted hover:text-ink"><Phone className="h-3.5 w-3.5" />{v.phone}</a>
            </motion.article>
          ))}
        </AnimatePresence>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Add a vendor">
        <form onSubmit={add} className="flex flex-col gap-3">
          <div><label htmlFor="vn" className="label">Company name</label><input id="vn" className="input mt-1" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Summit Roofing" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="vt" className="label">Trade</label>
              <select id="vt" className="input mt-1" value={form.trade} onChange={(e) => setForm({ ...form, trade: e.target.value })}>
                {['Plumbing', 'HVAC', 'Electrical', 'Locksmith', 'General repairs', 'Roofing', 'Pest control', 'Cleaning'].map((t) => <option key={t}>{t}</option>)}
              </select></div>
            <div><label htmlFor="va" className="label">Area</label>
              <select id="va" className="input mt-1" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })}>
                {['All properties', 'Oakwood Towers', 'Maple Court', 'Cedar Lofts'].map((t) => <option key={t}>{t}</option>)}
              </select></div>
          </div>
          <div><label htmlFor="vp" className="label">Phone</label><input id="vp" className="input mt-1" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+1 (555) 000-0000" /></div>
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="btn-primary">Add vendor</button>
          </div>
        </form>
      </Modal>
    </Page>
  );
}
