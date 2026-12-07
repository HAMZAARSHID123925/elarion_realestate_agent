import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { findUnit, properties, units, unitsOf, type Property, type Unit } from '@/data/mock';
import { cn, money } from '@/lib/utils';
import { BuildingPicker, Building3D, UnitDetail, statusMeta } from '@/components/building/Building3D';
import { Badge, Page, PageHeader, Reveal } from '@/components/ui';

export default function Properties() {
  const [params] = useSearchParams();
  const initialP = (params.get('b') as Property['id']) || 'oakwood';
  const initialU = params.get('u') || { oakwood: '4B', maple: '5D', cedar: '2A' }[initialP];
  const [pid, setPid] = useState<Property['id']>(initialP);
  const [unit, setUnit] = useState<Unit>(findUnit(initialP, initialU) ?? unitsOf(initialP)[0]);
  const [q, setQ] = useState('');
  const property = properties.find((p) => p.id === pid)!;
  const list = useMemo(() => unitsOf(pid).filter((u) => `${u.label} ${u.resident ?? 'vacant'} ${u.activity}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.status === 'maintenance' ? -1 : 0) - (b.status === 'maintenance' ? -1 : 0)), [pid, q]);
  const pick = (id: Property['id']) => { setPid(id); setUnit(findUnit(id, { oakwood: '4B', maple: '5D', cedar: '2A' }[id])!); };
  const occ = Math.round((units.filter((u) => u.status !== 'vacant').length / units.length) * 100);

  return (
    <Page>
      <Reveal>
        <PageHeader title="Properties" subtitle={`${properties.length} buildings · ${units.length} units · ${occ}% occupied. Rotate a building and click any window.`} />
      </Reveal>
      <Reveal><BuildingPicker value={pid} onChange={pick} /></Reveal>
      <Reveal className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_380px]">
        <div className="card bg-gradient-to-b from-sunken to-card p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
            <h2 className="text-headline-md">{property.name}</h2>
            <p className="text-body-sm text-muted">{property.address} · managed by {property.manager}</p>
          </div>
          <Building3D property={property} selected={unit.id} onSelect={setUnit} height={500} />
        </div>
        <UnitDetail unit={unit} property={property} full />
      </Reveal>

      <Reveal className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <h2 className="text-headline-md">Units at {property.name}</h2>
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <label htmlFor="unit-q" className="sr-only">Search units</label>
            <input id="unit-q" className="input pl-9" placeholder="Search unit or resident" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <div className="scroll-x thin-scroll max-h-[420px] overflow-y-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead className="sticky top-0 z-10 bg-sunken text-label-md text-muted">
              <tr><th className="px-4 py-3">Unit</th><th className="px-4 py-3">Resident</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Rent</th><th className="px-4 py-3">Latest AI activity</th></tr>
            </thead>
            <tbody className="divide-y divide-line text-body-sm">
              {list.map((u) => (
                <tr key={u.id} onClick={() => { setUnit(u); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  className={cn('cursor-pointer transition-colors', unit.id === u.id ? 'bg-lime/15' : 'hover:bg-sunken')}>
                  <td className="px-4 py-3 text-label-md">{u.label}</td>
                  <td className="px-4 py-3">{u.resident ?? <span className="text-muted">Vacant</span>}</td>
                  <td className="px-4 py-3"><Badge tone={u.id === 'oakwood-4B' ? 'bad' : statusMeta[u.status].tone} dot>{u.id === 'oakwood-4B' ? 'Emergency' : statusMeta[u.status].label}</Badge></td>
                  <td className="px-4 py-3 num">{money(u.rent)}</td>
                  <td className="max-w-[360px] truncate px-4 py-3 text-muted">{u.activity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Reveal>
    </Page>
  );
}
