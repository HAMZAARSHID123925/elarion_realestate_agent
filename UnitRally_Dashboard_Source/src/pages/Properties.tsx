/**
 * Properties, live from FastAPI:
 *   GET /api/v1/properties/dashboard               buildings + conversation counts
 *   GET /api/v1/properties/{id}                    units of the selected building
 *   GET /api/v1/leases?property_id=…               residents, rent, lease end per unit
 *   GET /api/v1/maintenance/tickets                open tickets per unit
 *   GET /api/v1/tenants?overdue_only=false         tenant names
 *
 * Unit status: open ticket -> maintenance (emergency if urgency is emergency),
 * else active lease -> occupied, else vacant.
 */
import { AlertTriangle, ArrowRight, Building2, CalendarClock, Search, User, Wallet, Wrench } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiGet } from '@/lib/api/client';
import type { Lease, MaintenanceTicket, PropertyDashboardResponse, PropertyDetail, TenantSummary } from '@/lib/api/types';
import { useApi } from '@/lib/api/useApi';
import { cn } from '@/lib/utils';
import { SectionError, Skeleton } from '@/components/live/states';
import { Building3D, BuildingPicker, layoutUnits, Legend, statusMeta, type UnitStatus } from '@/components/building/Building3D';
import { Badge, Empty, Page, PageHeader, Reveal } from '@/components/ui';

// Same formatting as the Overview: Indian digit grouping, no currency symbol (none stored).
const amount = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const isOpenTicket = (t: MaintenanceTicket) => !['RESOLVED', 'CLOSED'].includes((t.status || '').toUpperCase());
const isEmergencyTicket = (t: MaintenanceTicket) => ['emergency', 'critical'].includes((t.urgency || '').toLowerCase());
const today = () => new Date().toISOString().slice(0, 10);

type LiveUnit = {
  id: string; label: string; status: UnitStatus;
  resident: string | null; rent: number | null; leaseEnd: string | null;
  activeLeases: Lease[]; tickets: MaintenanceTicket[];
};

export default function Properties() {
  const [params, setParams] = useSearchParams();
  const cards = useApi(() => apiGet<PropertyDashboardResponse>('/api/v1/properties/dashboard?limit=50').then((r) => r.items));
  const tickets = useApi(() => apiGet<MaintenanceTicket[]>('/api/v1/maintenance/tickets?limit=100'));
  const tenants = useApi(() => apiGet<TenantSummary[]>('/api/v1/tenants?overdue_only=false&limit=100'));

  // The main Retry also recovers the lookups that failed with it.
  const reloadAll = () => {
    cards.reload();
    if (tickets.status === 'error') tickets.reload();
    if (tenants.status === 'error') tenants.reload();
  };

  const pid = params.get('b') ?? cards.data?.[0]?.property_id ?? null;
  const pick = (id: string) => setParams({ b: id }, { replace: true });

  const openByProperty = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tickets.data ?? []) if (t.property_id && isOpenTicket(t)) m.set(t.property_id, (m.get(t.property_id) ?? 0) + 1);
    return m;
  }, [tickets.data]);

  const items = (cards.data ?? []).map((p) => {
    const open = openByProperty.get(p.property_id) ?? 0;
    return {
      id: p.property_id,
      name: (p.title || p.address || p.property_id).trim(),
      subtitle: [`${p.units_count} unit${p.units_count === 1 ? '' : 's'}`, p.city?.trim()].filter(Boolean).join(' · '),
      floors: Math.max(1, Math.ceil(p.units_count / 4)),
      badges: [
        ...(open ? [{ tone: 'warn' as const, text: `${open} open ticket${open === 1 ? '' : 's'}` }] : []),
        ...(p.escalations_count ? [{ tone: 'bad' as const, text: `${p.escalations_count} escalated` }] : []),
      ],
    };
  });

  return (
    <Page>
      <Reveal>
        <PageHeader title="Properties"
          subtitle={cards.status === 'ok' ? `${cards.data.length} building${cards.data.length === 1 ? '' : 's'}. Rotate a building and click any window.` : 'Your buildings and units.'} />
      </Reveal>
      {cards.status === 'error' && <SectionError what="your properties" error={cards.error} onRetry={reloadAll} />}
      {cards.status === 'loading' && <div className="grid grid-cols-1 gap-3 sm:grid-cols-3"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>}
      {cards.status === 'ok' && cards.data.length === 0 && (
        <Reveal className="card p-2"><Empty icon={<Building2 className="h-6 w-6" />} title="No properties yet" text="Add a property in the backend and it will show up here." /></Reveal>
      )}
      {cards.status === 'ok' && cards.data.length > 0 && pid && (
        <>
          <Reveal><BuildingPicker items={items} value={pid} onChange={pick} /></Reveal>
          <PropertyView key={pid} pid={pid} card={cards.data.find((c) => c.property_id === pid)}
            tickets={tickets} tenants={tenants} />
        </>
      )}
    </Page>
  );
}

function PropertyView({ pid, card, tickets, tenants }: {
  pid: string;
  card: PropertyDashboardResponse['items'][number] | undefined;
  tickets: ReturnType<typeof useApi<MaintenanceTicket[]>>;
  tenants: ReturnType<typeof useApi<TenantSummary[]>>;
}) {
  const detail = useApi(() => apiGet<PropertyDetail>(`/api/v1/properties/${encodeURIComponent(pid)}`), [pid]);
  const leases = useApi(() => apiGet<Lease[]>(`/api/v1/leases?property_id=${encodeURIComponent(pid)}&limit=100`), [pid]);
  const [selected, setSelected] = useState<string | null>(null);
  const [q, setQ] = useState('');

  const tenantName = useMemo(() => new Map((tenants.data ?? []).map((t) => [t.tenant_id, t.tenant_name?.trim() || t.tenant_id])), [tenants.data]);

  const units: LiveUnit[] = useMemo(() => (detail.data?.units ?? []).map((u) => {
    const unitLeases = (leases.data ?? []).filter((l) => l.unit_id === u.unit_id && l.status.toLowerCase() === 'active')
      .sort((a, b) => b.lease_start_date.localeCompare(a.lease_start_date));
    const unitTickets = (tickets.data ?? []).filter((t) => t.unit_id === u.unit_id && isOpenTicket(t));
    const lease = unitLeases[0];
    const status: UnitStatus = unitTickets.some(isEmergencyTicket) ? 'emergency' : unitTickets.length ? 'maintenance' : lease ? 'occupied' : 'vacant';
    return {
      id: u.unit_id, label: u.unit_number.replace(/^(apt|apartment|unit|house|flat)\s*/i, '') || u.unit_id, status,
      resident: lease ? tenantName.get(lease.tenant_id) ?? lease.tenant_id : null,
      rent: lease ? lease.monthly_rent : null, leaseEnd: lease?.lease_end_date ?? null,
      activeLeases: unitLeases, tickets: unitTickets,
    };
  }), [detail.data, leases.data, tickets.data, tenantName]);

  const layout = useMemo(() => layoutUnits(units), [units]);
  const unit = units.find((u) => u.id === selected) ?? units[0];
  const name = (detail.data?.title || detail.data?.address || card?.title || card?.address || pid).trim();
  const fullUnitName = (id: string) => detail.data?.units.find((u) => u.unit_id === id)?.unit_number ?? id;
  const shown = units.filter((u) => `${fullUnitName(u.id)} ${u.resident ?? 'vacant'}`.toLowerCase().includes(q.toLowerCase()));
  const claimed = detail.data?.units_count ?? card?.units_count ?? 0;

  if (detail.status === 'error') return <SectionError what="this property" error={detail.error} onRetry={detail.reload} />;
  if (detail.status === 'loading') return <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_380px]"><Skeleton className="h-[520px]" /><Skeleton className="h-[520px]" /></div>;
  const d = detail.data;

  return (
    <>
      {leases.status === 'error' && <SectionError what="leases" error={leases.error} onRetry={leases.reload} />}
      {tickets.status === 'error' && <SectionError what="maintenance tickets" error={tickets.error} onRetry={tickets.reload} />}
      {tenants.status === 'error' && <SectionError what="tenant names" error={tenants.error} onRetry={tenants.reload} />}

      <Reveal className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_380px]">
        <div className="card bg-gradient-to-b from-sunken to-card p-4" data-testid="property-panel">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
            <h2 className="text-headline-md">{name}</h2>
            <p className="text-body-sm text-muted">{[d.address?.trim() !== name ? d.address?.trim() : null, d.city?.trim(), d.property_type].filter(Boolean).join(' · ') || 'No address details'}</p>
          </div>
          <div className="mt-2 flex flex-wrap gap-2 px-1 text-label-sm">
            <Badge tone="neutral">{units.length} unit{units.length === 1 ? '' : 's'} set up</Badge>
            {card && <Badge tone="neutral">{card.conversations_count} conversation{card.conversations_count === 1 ? '' : 's'}</Badge>}
            {card && card.maintenance_count > 0 && <Badge tone="info">{card.maintenance_count} maintenance conversation{card.maintenance_count === 1 ? '' : 's'}</Badge>}
            {card && card.escalations_count > 0 && <Badge tone="bad">{card.escalations_count} escalated</Badge>}
          </div>
          {claimed !== units.length && (
            <p className="mx-1 mt-3 flex items-start gap-2 rounded-md border border-warn/40 bg-warn/10 p-2.5 text-body-sm" data-testid="units-mismatch">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
              This property says it has {claimed} unit{claimed === 1 ? '' : 's'}, but {units.length === 0 ? 'none are' : `only ${units.length} ${units.length === 1 ? 'is' : 'are'}`} set up.
            </p>
          )}
          {units.length === 0 ? (
            <div className="py-10"><Empty icon={<Building2 className="h-6 w-6" />} title="No units set up yet" text="Add units to this property in the backend to see the building." /></div>
          ) : (
            <>
              <Building3D id={pid} name={name} units={layout.units} floors={layout.floors} perFloor={layout.perFloor}
                selected={unit?.id} onSelect={(u) => setSelected(u.id)} height={units.length > 8 ? 500 : 380} />
              <p className="px-1 text-label-sm text-muted">Units are drawn in rows of {layout.perFloor}; floor numbers aren’t stored for units yet.</p>
            </>
          )}
        </div>
        {unit ? <UnitPanel unit={unit} fullName={fullUnitName(unit.id)} property={name} tenantName={tenantName} /> : (
          <div className="flex flex-col gap-2 rounded-lg border border-line bg-sunken p-5 text-body-sm text-muted">
            <Legend />
            <p>Select a unit to see its resident, lease and open tickets.</p>
          </div>
        )}
      </Reveal>

      {units.length > 0 && (
        <Reveal className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
            <h2 className="text-headline-md">Units at {name}</h2>
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <label htmlFor="unit-q" className="sr-only">Search units</label>
              <input id="unit-q" className="input pl-9" placeholder="Search unit or resident" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          <div className="scroll-x thin-scroll max-h-[420px] overflow-y-auto">
            <table className="w-full min-w-[720px] text-left">
              <thead className="sticky top-0 z-10 bg-sunken text-label-md text-muted">
                <tr><th className="px-4 py-3">Unit</th><th className="px-4 py-3">Resident</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Monthly rent</th><th className="px-4 py-3">Lease ends</th></tr>
              </thead>
              <tbody className="divide-y divide-line text-body-sm" data-testid="units-table">
                {shown.map((u) => (
                  <tr key={u.id} onClick={() => { setSelected(u.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                    className={cn('cursor-pointer transition-colors', unit?.id === u.id ? 'bg-lime/15' : 'hover:bg-sunken')}>
                    <td className="px-4 py-3 text-label-md">{fullUnitName(u.id)}</td>
                    <td className="px-4 py-3">{u.resident ?? <span className="text-muted">Vacant</span>}</td>
                    <td className="px-4 py-3"><Badge tone={statusMeta[u.status].tone} dot>{statusMeta[u.status].label}</Badge></td>
                    <td className="px-4 py-3 num">{u.rent !== null ? amount.format(u.rent) : '—'}</td>
                    <td className="px-4 py-3 num">{u.leaseEnd ?? '—'}{u.activeLeases.length > 1 && <span className="ml-2 text-label-sm text-warn">+{u.activeLeases.length - 1} more active</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Reveal>
      )}
    </>
  );
}

function UnitPanel({ unit, fullName, property, tenantName }: { unit: LiveUnit; fullName: string; property: string; tenantName: Map<string, string> }) {
  const m = statusMeta[unit.status];
  const ended = unit.leaseEnd !== null && unit.leaseEnd < today();
  return (
    <div className="flex h-full flex-col gap-4 rounded-lg border border-line bg-sunken p-5" data-testid="unit-panel">
      <div>
        <Badge tone={m.tone} dot>{m.label}</Badge>
        <h3 className="mt-2 text-headline-md">{property} · {fullName}</h3>
        <p className="mt-0.5 flex items-center gap-1.5 text-body-sm text-muted"><User className="h-3.5 w-3.5" />{unit.resident ?? 'No active lease'}</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-md border border-line bg-card p-2.5">
          <p className="flex items-center gap-1 text-label-sm text-muted"><Wallet className="h-3 w-3" />Monthly rent</p>
          <p className="mt-0.5 text-label-md num">{unit.rent !== null ? amount.format(unit.rent) : '—'}</p>
        </div>
        <div className="rounded-md border border-line bg-card p-2.5">
          <p className="flex items-center gap-1 text-label-sm text-muted"><CalendarClock className="h-3 w-3" />Lease ends</p>
          <p className="mt-0.5 text-label-md num">{unit.leaseEnd ?? 'Open'}</p>
        </div>
      </div>
      {ended && (
        <p className="flex items-start gap-2 rounded-md border border-warn/40 bg-warn/10 p-2.5 text-body-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />This lease ended on {unit.leaseEnd} but is still marked active.
        </p>
      )}
      {unit.activeLeases.length > 1 && (
        <div className="rounded-md border border-warn/40 bg-warn/10 p-2.5 text-body-sm" data-testid="overlapping-leases">
          <p className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-warn" />{unit.activeLeases.length} active leases overlap on this unit:</p>
          <ul className="mt-1 list-disc pl-6 text-label-sm text-muted">
            {unit.activeLeases.map((l) => <li key={l.lease_id}>{l.lease_id} · {tenantName.get(l.tenant_id) ?? l.tenant_id} · {l.lease_start_date} → {l.lease_end_date}</li>)}
          </ul>
        </div>
      )}
      <div className="rounded-md border border-line bg-card p-3">
        <p className="flex items-center gap-1 text-label-sm text-muted"><Wrench className="h-3 w-3" />Open maintenance</p>
        {unit.tickets.length === 0 ? <p className="mt-1 text-body-sm">No open tickets.</p> : (
          <ul className="mt-1 flex flex-col gap-1 text-body-sm">
            {unit.tickets.map((t) => <li key={t.ticket_id}>#{t.ticket_id} · {t.category}{t.description ? `: ${t.description}` : ''}</li>)}
          </ul>
        )}
      </div>
      <div className="mt-auto flex flex-wrap gap-2">
        {unit.tickets.length > 0 && <Link to="/maintenance" className="btn-primary min-h-[38px]">Open maintenance <ArrowRight className="h-4 w-4" /></Link>}
        <Link to="/conversations" className="btn-ghost min-h-[38px]">Conversations <ArrowRight className="h-4 w-4" /></Link>
      </div>
    </div>
  );
}
