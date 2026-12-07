import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { findUnit, manager, properties, type Property, type Unit } from '@/data/mock';
import { AskPanel } from '@/components/layout/Ask';
import { ApprovalsPanel, KpiRow, LiveCommandCenter } from '@/components/overview/parts';
import { BuildingPicker, Building3D, UnitDetail } from '@/components/building/Building3D';
import { Page, Reveal } from '@/components/ui';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};
const today = () => new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

export default function Overview() {
  const [pid, setPid] = useState<Property['id']>('oakwood');
  const [unit, setUnit] = useState<Unit>(findUnit('oakwood', '4B')!);
  const property = properties.find((p) => p.id === pid)!;
  const pick = (id: Property['id']) => {
    setPid(id);
    const first = { oakwood: '4B', maple: '5D', cedar: '2A' }[id];
    setUnit(findUnit(id, first)!);
  };
  return (
    <Page>
      <Reveal>
        <h1 className="text-headline-lg sm:text-[30px] sm:leading-9">{greeting()}, {manager.short.split(' ')[0]}</h1>
        <p className="mt-1 text-body-sm text-muted">{today()} · 3 properties · Voice and WhatsApp live</p>
      </Reveal>
      <Reveal className="card p-4 sm:p-5"><AskPanel /></Reveal>
      <Reveal><KpiRow /></Reveal>
      <Reveal className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7"><LiveCommandCenter /></div>
        <div className="xl:col-span-5"><ApprovalsPanel /></div>
      </Reveal>
      <Reveal className="card flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-headline-md">Your buildings</h2>
            <p className="text-body-sm text-muted">Every window is a unit. Click one to see who lives there and what the AI did.</p>
          </div>
          <Link to="/properties" className="btn-ghost min-h-[36px]">All properties <ArrowRight className="h-4 w-4" /></Link>
        </div>
        <BuildingPicker value={pid} onChange={pick} />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_360px]">
          <div className="rounded-lg border border-line bg-gradient-to-b from-sunken to-card p-3">
            <Building3D property={property} selected={unit.id} onSelect={setUnit} height={420} />
          </div>
          <UnitDetail unit={unit} property={property} />
        </div>
      </Reveal>
    </Page>
  );
}
