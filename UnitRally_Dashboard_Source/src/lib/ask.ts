/** "Ask UnitRally": live from FastAPI (P6-8).
 *  POST /api/v1/faq/query answers as one company's tenants would be answered:
 *  only from that company's policy documents (with the source) or its listings.
 *  `context` from one answer goes back with the next question so a property
 *  search keeps its city, type and budget. No answers are made up in the browser. */
import { apiPost } from '@/lib/api/client';

export interface AskSource { title: string; section?: string | null; doc_id?: number }
export interface AskAnswer {
  q: string;
  text: string;
  company_id: string;
  intent: string | null;
  coverage: string | null;
  sources: AskSource[];
  would_hand_off: boolean;
  context: Record<string, unknown> | null;
}

export const suggestions = [
  'How much is the pet deposit?',
  'Where can my guests park?',
  'What are the office hours?',
  'Do you have 2-bed apartments in Austin under $2,000?',
];

const ASK_TIMEOUT_MS = 60_000;

export async function ask(question: string, companyId: string, context: AskAnswer['context']): Promise<AskAnswer> {
  const r = await apiPost<{
    query: string; answer: string; company_id: string; intent: string | null; coverage: string | null;
    sources: AskSource[]; would_hand_off: boolean; context: AskAnswer['context'];
  }>('/api/v1/faq/query', { query: question.trim(), company_id: companyId, context }, ASK_TIMEOUT_MS);
  return { q: r.query, text: r.answer, company_id: r.company_id, intent: r.intent, coverage: r.coverage,
    sources: r.sources ?? [], would_hand_off: r.would_hand_off, context: r.context };
}

export function sourcesLabel(a: AskAnswer): string {
  if (a.sources.length) {
    return a.sources.map((s) => (s.section ? `${s.title}, ${s.section}` : s.title)).join(' · ');
  }
  if (a.intent === 'PROPERTY' && !a.would_hand_off) return 'Company listings';
  return a.would_hand_off ? 'Not in the policy documents' : 'UnitRally assistant';
}
