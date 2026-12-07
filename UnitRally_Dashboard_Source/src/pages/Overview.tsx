import { apiGet } from '@/lib/api/client';
import type { DashboardMetrics, OverviewDashboard, PropertyDashboardResponse } from '@/lib/api/types';
import { useApi } from '@/lib/api/useApi';
import { AskPanel } from '@/components/layout/Ask';
import { AgentActivityPanel, LiveKpiRow, NeedsAttentionPanel, PropertiesPanel } from '@/components/overview/live';
import { Page, Reveal } from '@/components/ui';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};
const today = () => new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

export default function Overview() {
  const metrics = useApi(() => apiGet<DashboardMetrics>('/api/v1/dashboard/metrics'));
  const overview = useApi(async () => {
    const o = await apiGet<OverviewDashboard>('/api/v1/dashboard/overview');
    return { ...o, recent_activity: o.recent_activity ?? [], automation_status: o.automation_status ?? [] };
  });
  const properties = useApi(() =>
    apiGet<PropertyDashboardResponse>('/api/v1/properties/dashboard?limit=50').then((r) => r.items),
  );

  const count = metrics.data?.total_properties;
  return (
    <Page>
      <Reveal>
        <h1 className="text-headline-lg sm:text-[30px] sm:leading-9">{greeting()}</h1>
        <p className="mt-1 text-body-sm text-muted">
          {today()}{count !== undefined && ` · ${count} ${count === 1 ? 'property' : 'properties'}`}
        </p>
      </Reveal>
      {/* Ask still uses the local demo matcher; wired to POST /api/v1/faq/query in step 7. */}
      <Reveal className="card p-4 sm:p-5"><AskPanel /></Reveal>
      <Reveal><LiveKpiRow metrics={metrics} overview={overview} /></Reveal>
      <Reveal className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7"><AgentActivityPanel overview={overview} /></div>
        <div className="xl:col-span-5"><NeedsAttentionPanel overview={overview} /></div>
      </Reveal>
      <Reveal><PropertiesPanel properties={properties} /></Reveal>
    </Page>
  );
}
