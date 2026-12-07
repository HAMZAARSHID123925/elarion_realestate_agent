import { Download, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { kpis, reportSeries, savingsOf, STAFF_HOURLY_COST } from '@/data/mock';
import { AreaChart, BarChart, Donut } from '@/components/charts';
import { CountUp, Page, PageHeader, Reveal } from '@/components/ui';

const days = Array.from({ length: 30 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 29 + i); return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); });

const inFrame = (() => { try { return window.self !== window.top; } catch { return true; } })();

function exportPdf() {
  if (inFrame) { toast('PDF export opens the print dialog in the deployed app. It is turned off inside this preview.'); return; }
  window.print();
}

function exportCsv() {
  const k = kpis['30d'];
  const rows = [
    ['Metric', 'Last 30 days'],
    ['Conversations handled by AI', k.convos], ['Missed calls recovered', k.missed], ['Staff hours saved', k.hours],
    ['Estimated savings (USD)', savingsOf(k.hours)], ['Automation rate (%)', k.automation],
    ['Tickets closed', reportSeries.ticketsWeekly.reduce((s, w) => s + w.v, 0)], ['Avg time to resolve (h)', 4.2],
    ['Rent: paid or promised after reminder', '21 of 38'], ['Leasing inquiries', 47], ['Viewings booked', 19],
  ];
  const csv = rows.map((r) => r.join(',')).join('\n');
  if (inFrame) {
    navigator.clipboard?.writeText(csv).then(() => toast.success('Report copied as CSV. Paste it into Excel or Google Sheets.'), () => toast('Downloads are disabled in this preview. They work in the deployed app.'));
    return;
  }
  const blob = new Blob([csv], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'unitrally-report-30-days.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast.success('Report downloaded as CSV');
}

export default function Reports() {
  const k = kpis['30d'];
  const savings = savingsOf(k.hours);
  return (
    <Page>
      <Reveal>
        <PageHeader title="Reports" subtitle="What the AI did in the last 30 days, and what it was worth."
          actions={<>
            <button type="button" className="btn-ghost no-print" onClick={exportCsv}><Download className="h-4 w-4" /> Export CSV</button>
            <button type="button" className="btn-primary no-print" onClick={exportPdf}><FileText className="h-4 w-4" /> Export PDF</button>
          </>} />
      </Reveal>

      <Reveal className="on-dark grid grid-cols-1 gap-6 rounded-xl bg-forest p-6 text-cream shadow-lift dark:bg-forest-900 lg:grid-cols-[1fr_1.4fr]">
        <div className="flex flex-col justify-between gap-4">
          <div>
            <p className="text-label-md text-lime">Estimated return · last 30 days</p>
            <p className="mt-2 font-display text-[48px] font-bold leading-none tracking-tight"><CountUp value={savings} prefix="$" duration={1200} /></p>
            <p className="mt-2 text-body-sm text-cream/70"><CountUp value={k.hours} decimals={1} /> staff hours saved at ${STAFF_HOURLY_COST}/hour</p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[{ l: 'Conversations', v: k.convos }, { l: 'Missed calls saved', v: k.missed }, { l: 'Automated', v: k.automation, s: '%' }].map((x) => (
              <div key={x.l} className="rounded-md border border-white/10 bg-white/[0.04] p-3">
                <p className="text-label-sm text-cream/60">{x.l}</p>
                <p className="font-display text-[22px] font-bold"><CountUp value={x.v} suffix={x.s} /></p>
              </div>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-label-sm text-cream/60">Savings over the month (thousands of $)</p>
          <AreaChart dark data={reportSeries.savingsCumulative} height={190} labels={['Day 1', '', '', '', 'Day 15', '', '', '', '', 'Day 30']} format={(v) => `$${v.toFixed(1)}k`} min={0} />
        </div>
      </Reveal>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Reveal className="card p-5">
          <div className="flex items-start justify-between gap-3">
            <div><h2 className="text-headline-md">AI performance</h2><p className="text-body-sm text-muted">Share of conversations fully handled by AI</p></div>
            <p className="font-display text-[30px] font-bold">94.2%</p>
          </div>
          <div className="mt-4"><AreaChart data={reportSeries.automation30} labels={days} min={85} max={97} format={(v) => `${v}% automated`} /></div>
          <p className="mt-2 text-label-sm text-muted">1.2 s average answer time · 5.8% handed to a person</p>
        </Reveal>
        <Reveal className="card p-5">
          <div className="flex items-start justify-between gap-3">
            <div><h2 className="text-headline-md">Maintenance</h2><p className="text-body-sm text-muted">Tickets closed per week</p></div>
            <div className="text-right"><p className="font-display text-[30px] font-bold">4.2h</p><p className="text-label-sm text-muted">avg time to resolve</p></div>
          </div>
          <div className="mt-4"><BarChart data={reportSeries.ticketsWeekly} format={(v) => `${v} tickets`} /></div>
          <p className="mt-2 text-label-sm text-muted">Resolve time dropped from 5.6h to 4.2h this month.</p>
        </Reveal>
        <Reveal className="card p-5">
          <h2 className="text-headline-md">Rent reminders</h2>
          <p className="mb-4 text-body-sm text-muted">What residents did after the AI reminded them (38 reminded)</p>
          <Donut data={reportSeries.rentOutcome} center={{ value: '55%', label: 'paid or promised' }} />
        </Reveal>
        <Reveal className="card p-5">
          <div className="flex items-start justify-between gap-3">
            <div><h2 className="text-headline-md">Leasing</h2><p className="text-body-sm text-muted">Inquiries per day this week</p></div>
            <div className="text-right"><p className="font-display text-[30px] font-bold">19</p><p className="text-label-sm text-muted">viewings booked</p></div>
          </div>
          <div className="mt-4"><BarChart data={reportSeries.leasingDaily.map((d) => ({ label: d.label, v: d.after, v2: d.office }))} stacked={{ a: 'After hours', b: 'Office hours' }} /></div>
          <div className="mt-2 flex gap-4 text-label-sm text-muted">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-forest dark:bg-lime" /> After hours</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-line2" /> Office hours</span>
          </div>
        </Reveal>
      </div>
      <p className="text-label-sm text-muted">Sample data for this preview. Live numbers come from the UnitRally backend.</p>
    </Page>
  );
}
