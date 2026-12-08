/**
 * Conversations inbox, live from FastAPI:
 *   GET  /api/v1/dashboard/conversations              list (server-side filters + search)
 *   GET  /api/v1/dashboard/conversations/{id}         header + transcript
 *   POST /api/v1/dashboard/conversations/{id}/review  "Mark reviewed"
 *
 * Not shown until the backend supports them: replying from the dashboard, "take over",
 * AI summaries, call recordings and the per-workflow step tracker.
 */
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Inbox, Mail, MessageCircle, Phone, Search, Globe } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { apiGet, apiPost } from '@/lib/api/client';
import type { ConversationDetail, ConversationsList, ConversationSummary } from '@/lib/api/types';
import { useApi } from '@/lib/api/useApi';
import { cn } from '@/lib/utils';
import { ago, SectionError, Skeleton } from '@/components/live/states';
import { Badge, Empty, Page, PageHeader, Reveal, Segmented, type Tone } from '@/components/ui';

function ChannelGlyph({ channel, className }: { channel: string; className?: string }) {
  const c = channel.toLowerCase();
  const I = c === 'voice' ? Phone : c === 'email' ? Mail : c === 'web' ? Globe : MessageCircle;
  return <I className={cn('h-4 w-4', className)} aria-label={channel} />;
}

export function urgencyToneOf(u: string | null): Tone {
  switch ((u || '').toLowerCase()) {
    case 'critical': case 'emergency': return 'bad';
    case 'high': return 'warn';
    case 'medium': return 'info';
    default: return 'neutral';
  }
}
export function statusToneOf(s: string): Tone {
  const v = s.toLowerCase();
  if (v.includes('escalat')) return 'bad';
  if (v.includes('approval') || v.includes('waiting')) return 'warn';
  if (v.includes('resolved')) return 'ok';
  return 'info';
}
const where = (c: ConversationSummary) => [c.property_name?.trim(), c.unit_number].filter(Boolean).join(' · ') || 'No property linked';

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function Conversations() {
  const [params, setParams] = useSearchParams();
  const [channel, setChannel] = useState<'all' | 'whatsapp' | 'email' | 'voice'>('all');
  const [status, setStatus] = useState<'all' | 'AI Resolved' | 'Escalated'>('all');
  const [urg, setUrg] = useState<'all' | 'CRITICAL' | 'High' | 'Normal'>('all');
  const [q, setQ] = useState('');
  const search = useDebounced(q.trim(), 300);
  const detailRef = useRef<HTMLDivElement>(null);

  const qs = new URLSearchParams({ limit: '100' });
  if (channel !== 'all') qs.set('channel', channel);
  if (status !== 'all') qs.set('status', status);
  if (urg !== 'all') qs.set('urgency', urg);
  if (search) qs.set('search', search);
  const query = qs.toString();
  const list = useApi(() => apiGet<ConversationsList>(`/api/v1/dashboard/conversations?${query}`), [query]);

  const items = list.data?.items ?? [];
  const selectedId = params.get('id') ?? items[0]?.conversation_id ?? null;
  const select = (id: string) => {
    setParams({ id }, { replace: true });
    if (window.innerWidth < 1280) setTimeout(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  const filtered = channel !== 'all' || status !== 'all' || urg !== 'all' || !!search;

  const selectCls = 'input min-h-[36px] w-auto py-0 text-label-md';
  return (
    <Page>
      <Reveal><PageHeader title="Conversations" subtitle="Every tenant conversation the AI handled, with its full transcript." /></Reveal>

      <Reveal className="card flex flex-wrap items-center gap-2 p-3">
        <Segmented label="Channel" size="sm" value={channel} onChange={setChannel}
          options={[{ value: 'all', label: 'All' }, { value: 'whatsapp', label: 'WhatsApp' }, { value: 'email', label: 'Email' }, { value: 'voice', label: 'Voice' }]} />
        <label className="sr-only" htmlFor="f-urg">Urgency</label>
        <select id="f-urg" className={selectCls} value={urg} onChange={(e) => setUrg(e.target.value as typeof urg)}>
          <option value="all">Any urgency</option><option value="CRITICAL">Critical</option><option value="High">High</option><option value="Normal">Normal</option>
        </select>
        <label className="sr-only" htmlFor="f-status">Status</label>
        <select id="f-status" className={selectCls} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="all">Any status</option><option value="AI Resolved">AI Resolved</option><option value="Escalated">Escalated</option>
        </select>
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <label className="sr-only" htmlFor="f-q">Search conversations</label>
          <input id="f-q" className="input min-h-[36px] pl-9 text-label-md" placeholder="Search name, ID or address" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </Reveal>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        <Reveal className="flex flex-col gap-2 xl:col-span-4">
          {list.status === 'error' && <SectionError what="conversations" error={list.error} onRetry={list.reload} />}
          {list.status === 'loading' && [0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}
          {list.status === 'ok' && (
            <>
              <p className="px-1 text-label-sm text-muted" data-testid="conv-count">
                {list.data.total} conversation{list.data.total === 1 ? '' : 's'}{list.data.total > items.length ? ` (showing ${items.length})` : ''}
              </p>
              {items.length === 0 && (filtered
                ? <Empty icon={<Inbox className="h-6 w-6" />} title="Nothing matches" text="Try clearing a filter." />
                : <Empty icon={<Inbox className="h-6 w-6" />} title="No conversations yet" text="Conversations appear here once tenants message the AI on WhatsApp or email." />)}
              <AnimatePresence initial={false}>
                {items.map((x) => {
                  const sel = x.conversation_id === selectedId;
                  return (
                    <motion.button layout key={x.conversation_id} type="button" onClick={() => select(x.conversation_id)} data-testid="conv-item"
                      initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }}
                      className={cn('relative flex flex-col gap-1.5 rounded-lg border bg-card p-3.5 text-left transition',
                        sel ? 'border-forest shadow-lift dark:border-lime' : 'border-line hover:border-line2')}>
                      {sel && <motion.span layoutId="conv-sel" className="absolute inset-y-3 left-0 w-1 rounded-r-full bg-lime" />}
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5 text-label-md">
                          <ChannelGlyph channel={x.channel} className="h-3.5 w-3.5 shrink-0 text-muted" />
                          <span className="truncate">{x.contact_name}</span>
                        </span>
                        {x.urgency && <Badge tone={urgencyToneOf(x.urgency)}>{x.urgency}</Badge>}
                      </span>
                      <span className="truncate text-body-sm text-muted">{x.intent ?? 'No intent yet'} · {where(x)}</span>
                      <span className="flex items-center justify-between text-label-sm text-muted">
                        <span className="flex items-center gap-1.5">
                          <Badge tone={statusToneOf(x.status)}>{x.status}</Badge>
                          {x.is_reviewed && <span className="flex items-center gap-1"><CheckCircle2 className="h-3 w-3" />Reviewed</span>}
                        </span>
                        <span className="num">{ago(x.last_message_at)}</span>
                      </span>
                    </motion.button>
                  );
                })}
              </AnimatePresence>
            </>
          )}
        </Reveal>

        <Reveal className="xl:col-span-8">
          <div ref={detailRef} className="scroll-mt-20">
            {selectedId
              ? <ConversationPane key={selectedId} id={selectedId} onReviewed={list.reload} />
              : list.status === 'ok' && items.length > 0 ? null : (
                <div className="card p-6 text-body-sm text-muted">Select a conversation to see its transcript.</div>
              )}
          </div>
        </Reveal>
      </div>
    </Page>
  );
}

function ConversationPane({ id, onReviewed }: { id: string; onReviewed: () => void }) {
  const detail = useApi(() => apiGet<ConversationDetail>(`/api/v1/dashboard/conversations/${encodeURIComponent(id)}`), [id]);
  const [reviewing, setReviewing] = useState(false);

  async function markReviewed() {
    setReviewing(true);
    try {
      await apiPost(`/api/v1/dashboard/conversations/${encodeURIComponent(id)}/review`);
      toast.success('Marked as reviewed');
      detail.reload();
      onReviewed();
    } catch (e) {
      toast.error(`Couldn’t mark as reviewed. ${e instanceof Error ? e.message : ''}`);
    } finally {
      setReviewing(false);
    }
  }

  if (detail.status === 'loading') return <div className="card flex flex-col gap-4 p-5"><Skeleton className="h-10" /><Skeleton className="h-64" /></div>;
  if (detail.status === 'error') return <SectionError what="this conversation" error={detail.error} onRetry={detail.reload} />;
  const c = detail.data;

  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}
      aria-label="Conversation detail" className="card flex flex-col gap-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-headline-md">{c.contact_name}</h2>
            {c.urgency && <Badge tone={urgencyToneOf(c.urgency)} dot>{c.urgency}</Badge>}
            <Badge tone={statusToneOf(c.status)}>{c.status}</Badge>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-body-sm text-muted">
            <span className="flex items-center gap-1"><ChannelGlyph channel={c.channel} className="h-3.5 w-3.5" />{c.channel}</span>
            · #{c.conversation_id} · {where(c)}
          </p>
        </div>
        <button type="button" className={c.is_reviewed ? 'btn-ghost' : 'btn-lime'} disabled={c.is_reviewed || reviewing} onClick={() => void markReviewed()}>
          <CheckCircle2 className="h-4 w-4" />{c.is_reviewed ? 'Reviewed' : reviewing ? 'Saving…' : 'Mark reviewed'}
        </button>
      </div>

      <dl className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {[
          ['Intent', c.intent ?? '—'],
          ['Workflow', c.workflow_triggered ?? '—'],
          ['Human involved', c.human_intervention ?? '—'],
          ['Started', c.created_at ? new Date(c.created_at).toLocaleString() : '—'],
        ].map(([k, v]) => (
          <div key={k} className="rounded-md border border-line p-3"><dt className="text-label-sm text-muted">{k}</dt><dd className="mt-0.5 text-label-md">{v}</dd></div>
        ))}
      </dl>

      <div className="flex flex-col gap-3">
        <h3 className="text-title-md">Transcript <span className="text-label-sm font-normal text-muted">({c.messages.length} messages)</span></h3>
        <div className="flex flex-col gap-3 rounded-md border border-line bg-sunken p-4" data-testid="transcript">
          {c.messages.length === 0 && <p className="text-body-sm text-muted">No messages recorded.</p>}
          {c.messages.map((m) => {
            const kind = m.sender_type.toLowerCase();
            if (kind === 'system') {
              return (
                <p key={m.message_id} className="self-center rounded-full bg-card px-3 py-1 text-label-sm text-muted">
                  {m.system_event || m.content}
                </p>
              );
            }
            const mine = kind !== 'tenant';
            return (
              <div key={m.message_id} className={cn('flex max-w-[85%] flex-col gap-1', mine ? 'self-end items-end' : 'self-start')}>
                <span className="text-label-sm text-muted">{m.sender_name} · {m.timestamp ? new Date(m.timestamp).toLocaleString() : ''}</span>
                <p className={cn('whitespace-pre-wrap rounded-lg px-3.5 py-2.5 text-body-sm leading-5',
                  kind === 'tenant' && 'rounded-tl-sm border border-line bg-card',
                  kind === 'ai' && 'rounded-tr-sm bg-forest text-cream dark:bg-forest-900',
                  kind !== 'tenant' && kind !== 'ai' && 'rounded-tr-sm bg-lime text-forest')}>{m.content}</p>
              </div>
            );
          })}
        </div>
        <p className="text-label-sm text-muted">Replying to tenants from the dashboard isn’t connected yet. The AI replies on the tenant’s own channel.</p>
      </div>
    </motion.section>
  );
}
