/**
 * Overview sections backed by the FastAPI backend:
 *   GET /api/v1/dashboard/metrics
 *   GET /api/v1/dashboard/overview
 *   GET /api/v1/properties/dashboard
 * Each section takes its own ApiState, so one failing endpoint never blanks the page.
 */
import { AlertTriangle, ArrowRight, Building2, MessagesSquare, RefreshCw, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { DashboardMetrics, NeedsAttentionItem, OverviewDashboard, PropertyDashboardCard } from '@/lib/api/types';
import type { ApiState } from '@/lib/api/useApi';
import { cn } from '@/lib/utils';
import { Badge, CountUp, Empty, TiltCard, type Tone } from '@/components/ui';
import { AIOrb } from '@/components/overview/parts';

type Section<T> = ApiState<T> & { reload: () => void };

// Same formatting unit-rally uses: Indian digit grouping, no currency symbol
// (the backend stores rent_amount without a currency).
const amount = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

const duration = (s: number) => (s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);

/* ----------------------------- shared states ----------------------------- */

export function SectionError({ what, error, onRetry, dark }: { what: string; error: string; onRetry: () => void; dark?: boolean }) {
  return (
    <div role="alert" className={cn('flex flex-wrap items-center justify-between gap-3 rounded-md border p-4 text-body-sm',
      dark ? 'border-bad/50 bg-bad/15 text-cream' : 'border-bad/40 bg-bad/5')}>
      <span className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-bad" />
        <span><strong>Couldn’t load {what}.</strong> <span className={dark ? 'text-cream/70' : 'text-muted'}>{error}</span></span>
      </span>
      <button type="button" onClick={onRetry} className={cn('btn min-h-[32px] px-3', dark ? 'text-lime hover:bg-white/10' : 'btn-ghost')}>
        <RefreshCw className="h-3.5 w-3.5" /> Retry
      </button>
    </div>
  );
}

function Skeleton({ className, dark }: { className?: string; dark?: boolean }) {
  return <div aria-hidden="true" className={cn('animate-pulse rounded-md', dark ? 'bg-white/10' : 'bg-sunken', className)} />;
}

/* --------------------------------- KPI row --------------------------------- */

interface Kpi { label: string; value: number; decimals?: number; suffix?: string; note: string; format?: (n: number) => string }

export function LiveKpiRow({ metrics, overview }: { metrics: Section<DashboardMetrics>; overview: Section<OverviewDashboard> }) {
  const stats = overview.data?.stats;
  const m = metrics.data;
  const openItems = overview.data?.needs_attention.length ?? 0;

  const fromOverview: Kpi[] = stats ? [
    { label: 'Conversations handled', value: stats.conversations ?? 0, note: `${stats.ai_resolved ?? 0} resolved by AI` },
    { label: 'Automation rate', value: stats.automation_rate ?? 0, decimals: 1, suffix: '%', note: 'Resolved without a human' },
    { label: 'Avg. AI response time', value: stats.avg_response_time_seconds ?? 0, format: duration, note: 'Tenant message → AI reply' },
  ] : [];
  const fromMetrics: Kpi[] = m ? [
    { label: 'Open maintenance tickets', value: m.open_maintenance_tickets, note: `${m.total_properties} properties · ${m.total_tenants} tenants` },
    { label: 'Outstanding rent', value: m.outstanding_rent, format: (n) => amount.format(n), note: `${m.active_leases} active leases` },
  ] : [];

  return (
    <section aria-label="What the AI did for you" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-headline-md">What the AI did for you</h2>
        <span className="text-label-sm text-muted">All time · live from the backend</span>
      </div>
      {overview.status === 'error' && <SectionError what="conversation stats" error={overview.error} onRetry={overview.reload} />}
      {metrics.status === 'error' && <SectionError what="portfolio metrics" error={metrics.error} onRetry={metrics.reload} />}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-6">
        {overview.status === 'loading' && [0, 1, 2].map((i) => <Skeleton key={`o${i}`} className="min-h-[132px]" />)}
        {metrics.status === 'loading' && [0, 1].map((i) => <Skeleton key={`m${i}`} className="min-h-[132px]" />)}
        {[...fromOverview, ...fromMetrics].map((c) => (
          <TiltCard key={c.label} className="card flex min-h-[132px] flex-col justify-between overflow-hidden p-3.5 sm:p-4">
            <p className="text-body-sm text-muted">{c.label}</p>
            <p className="mt-2 font-display text-[26px] font-bold leading-none tracking-tight sm:text-[30px]">
              {c.format ? c.format(c.value) : <CountUp value={c.value} decimals={c.decimals} suffix={c.suffix} />}
            </p>
            <span className="mt-3 text-label-sm text-ok-ink dark:text-lime">{c.note}</span>
          </TiltCard>
        ))}
        {overview.status === 'ok' && (
          <TiltCard className={cn('card flex min-h-[132px] flex-col justify-between overflow-hidden p-3.5 sm:p-4', openItems > 0 && 'border-bad/40')}>
            <p className="flex items-center justify-between text-body-sm text-muted">Needs your attention {openItems > 0 && <span className="live-dot red" />}</p>
            <p className="mt-2 font-display text-[26px] font-bold leading-none sm:text-[30px]"><CountUp value={openItems} duration={400} /></p>
            <span className={cn('mt-3 text-label-sm', openItems ? 'text-bad-ink dark:text-[#FCA5A5]' : 'text-ok-ink dark:text-lime')}>
              {openItems ? 'Open escalations, see below' : 'All clear'}
            </span>
          </TiltCard>
        )}
      </div>
    </section>
  );
}

/* --------------------------- AI activity (dark panel) --------------------------- */

export function AgentActivityPanel({ overview }: { overview: Section<OverviewDashboard> }) {
  const d = overview.data;
  return (
    <section aria-label="AI activity" className="on-dark flex h-full flex-col gap-4 rounded-xl border border-forest-500/70 bg-forest p-5 text-cream shadow-lift dark:bg-forest-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <AIOrb size={48} />
          <div>
            <h2 className="text-headline-md text-cream">AI activity</h2>
            <p className="text-body-sm text-cream/60">Runs per workflow and the latest AI replies</p>
          </div>
        </div>
        {d && <span className="rounded-full border border-lime/30 bg-lime/10 px-3 py-1 text-label-sm text-lime">
          {d.agent_activity_today.reduce((n, w) => n + w.runs, 0)} runs
        </span>}
      </div>

      {overview.status === 'error' && <SectionError dark what="AI activity" error={overview.error} onRetry={overview.reload} />}
      {overview.status === 'loading' && <div className="flex flex-col gap-3">{[0, 1, 2, 3].map((i) => <Skeleton dark key={i} className="h-10" />)}</div>}

      {d && (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="flex flex-col gap-3 rounded-md bg-white/[0.04] p-4">
            <p className="text-label-sm text-cream/50">Workflows</p>
            {d.agent_activity_today.length === 0 && <p className="text-body-sm text-cream/60">No workflow runs yet.</p>}
            {d.agent_activity_today.map((w) => (
              <div key={w.workflow} className="flex flex-col gap-1.5">
                <div className="flex justify-between gap-2 text-label-sm text-cream/70">
                  <span className="truncate text-cream">{w.workflow}</span>
                  <span className="num shrink-0">{w.runs} runs · {Math.round(w.rate)}% AI</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-lime transition-[width] duration-700" style={{ width: `${Math.min(100, Math.max(0, w.rate))}%` }} />
                </div>
              </div>
            ))}
          </div>

          <div className="thin-scroll flex max-h-[320px] flex-col gap-2.5 overflow-y-auto pr-1" aria-label="Latest AI replies">
            <p className="text-label-sm text-cream/50">Latest AI replies</p>
            {d.recent_activity.length === 0 && <p className="text-body-sm text-cream/60">No AI replies yet.</p>}
            {d.recent_activity.map((r, i) => (
              <div key={i} className="flex flex-col gap-1">
                <span className="flex justify-between gap-2 text-label-sm text-lime"><span className="truncate">{r.agent || 'UnitRally AI'}</span><span className="num shrink-0 text-cream/50">{r.time_str}</span></span>
                <span className="rounded-lg rounded-tl-sm bg-lime/[0.13] px-3.5 py-2.5 text-body-sm leading-5 text-cream">{r.summary}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <Link to="/conversations" className="mt-auto inline-flex items-center gap-1.5 self-start text-label-md text-cream/70 underline-offset-2 hover:text-lime hover:underline">
        <MessagesSquare className="h-4 w-4" /> All conversations
      </Link>
    </section>
  );
}

/* ------------------------------ needs attention ------------------------------ */

const severityTone = (s: string): Tone => {
  const v = s.toUpperCase();
  return v === 'CRITICAL' ? 'bad' : v === 'ESCALATION' ? 'warn' : v === 'APPROVAL' ? 'info' : 'neutral';
};

function AttentionCard({ item }: { item: NeedsAttentionItem }) {
  const critical = item.severity.toUpperCase() === 'CRITICAL';
  return (
    <div className={cn('flex flex-col gap-2 rounded-lg border bg-card p-4', critical ? 'border-bad/60 shadow-[0_0_0_3px_rgb(220_38_38/.08)]' : 'border-line')}>
      <div className="flex items-center justify-between gap-2">
        <Badge tone={severityTone(item.severity)} dot>{critical && <AlertTriangle className="-ml-0.5 h-3 w-3" />}{item.severity}</Badge>
        <span className="text-label-sm text-muted">#{item.id}</span>
      </div>
      <h3 className="text-title-md">{item.title || 'Escalation'}</h3>
      <p className="text-body-sm text-muted">{item.workflow}</p>
    </div>
  );
}

export function NeedsAttentionPanel({ overview }: { overview: Section<OverviewDashboard> }) {
  const items = overview.data?.needs_attention ?? [];
  return (
    <section aria-label="Needs your attention" className="card flex h-full flex-col gap-3 p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-headline-md">Needs your attention</h2>
        {overview.status === 'ok' && <Badge tone={items.length ? 'bad' : 'ok'}>{items.length ? `${items.length} open` : 'All done'}</Badge>}
      </div>
      <p className="-mt-1 text-body-sm text-muted">Open escalations the AI handed to a person.</p>
      {overview.status === 'error' && <SectionError what="escalations" error={overview.error} onRetry={overview.reload} />}
      {overview.status === 'loading' && [0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}
      {overview.status === 'ok' && items.length === 0 && (
        <Empty icon={<AlertTriangle className="h-5 w-5" />} title="Nothing waiting" text="The AI handled everything." />
      )}
      <div className="thin-scroll flex max-h-[520px] flex-col gap-3 overflow-y-auto pr-1">
        {items.map((a) => <AttentionCard key={a.id} item={a} />)}
      </div>
    </section>
  );
}

/* --------------------------------- properties --------------------------------- */

function PropertyCard({ p }: { p: PropertyDashboardCard }) {
  const where = [p.address, p.city].filter(Boolean).join(', ');
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-title-md">{p.title || where || p.property_id}</h3>
          <p className="truncate text-body-sm text-muted">{where || p.property_type || '—'}</p>
        </div>
        <Badge tone={p.status.toLowerCase() === 'active' ? 'ok' : 'neutral'}>{p.status}</Badge>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          { icon: Building2, label: 'Units', v: p.units_count },
          { icon: MessagesSquare, label: 'Chats', v: p.conversations_count },
          { icon: Wrench, label: 'Repairs', v: p.maintenance_count },
        ].map(({ icon: Icon, label, v }) => (
          <div key={label} className="rounded-md bg-sunken px-2 py-2">
            <Icon className="mx-auto h-3.5 w-3.5 text-muted" />
            <p className="num mt-1 text-title-md">{v}</p>
            <p className="text-label-sm text-muted">{label}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {p.escalations_count > 0 && <Badge tone="bad" dot>{p.escalations_count} escalated</Badge>}
        {p.active_automations.map((a) => <Badge key={a} tone="lime">{a}</Badge>)}
      </div>
    </div>
  );
}

export function PropertiesPanel({ properties }: { properties: Section<PropertyDashboardCard[]> }) {
  const list = properties.data ?? [];
  return (
    <section aria-label="Your properties" className="card flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-headline-md">Your properties</h2>
          <p className="text-body-sm text-muted">Conversations, repairs and escalations per property.</p>
        </div>
        <Link to="/properties" className="btn-ghost min-h-[36px]">All properties <ArrowRight className="h-4 w-4" /></Link>
      </div>
      {properties.status === 'error' && <SectionError what="properties" error={properties.error} onRetry={properties.reload} />}
      {properties.status === 'ok' && list.length === 0 && (
        <Empty icon={<Building2 className="h-5 w-5" />} title="No properties yet" text="Add a property in the backend to see it here." />
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {properties.status === 'loading' && [0, 1, 2].map((i) => <Skeleton key={i} className="h-44" />)}
        {list.map((p) => <PropertyCard key={p.property_id} p={p} />)}
      </div>
    </section>
  );
}
