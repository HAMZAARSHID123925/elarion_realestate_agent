import { CheckCircle2, CircleAlert, PhoneIncoming, Timer } from 'lucide-react';
import { recentCalls } from '@/data/mock';
import { LiveCommandCenter, MiniStat } from '@/components/overview/parts';
import { Badge, ChannelIcon, Page, PageHeader, Reveal, channelName } from '@/components/ui';

export default function LiveCalls() {
  return (
    <Page>
      <Reveal><PageHeader title="Live calls" subtitle="Watch the AI answer residents and leads in real time. Step in any time." /></Reveal>
      <Reveal className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat icon={PhoneIncoming} label="Calls today" value="41" />
        <MiniStat icon={Timer} label="Avg answer time" value="1.2 s" />
        <MiniStat icon={CheckCircle2} label="Resolved by AI" value="94%" />
        <MiniStat icon={CircleAlert} label="Handed to a person" value="3" />
      </Reveal>
      <Reveal><LiveCommandCenter large /></Reveal>
      <Reveal className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-headline-md">Earlier today</h2>
          <span className="text-label-sm text-muted">{recentCalls.length} finished conversations</span>
        </div>
        <ul className="divide-y divide-line">
          {recentCalls.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 transition hover:bg-sunken">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-sunken"><ChannelIcon channel={c.channel} /></span>
              <div className="min-w-[180px] flex-1">
                <p className="text-title-md">{c.name}</p>
                <p className="text-body-sm text-muted">{c.where} · {channelName(c.channel)}</p>
              </div>
              <p className="min-w-[200px] flex-[2] text-body-sm">{c.outcome}</p>
              <Badge tone={c.resolved ? 'ok' : 'warn'}>{c.resolved ? 'Resolved by AI' : 'Escalated'}</Badge>
              <span className="w-16 text-right text-label-sm text-muted num">{c.time}</span>
            </li>
          ))}
        </ul>
      </Reveal>
    </Page>
  );
}
