/**
 * Backend connection layer (FastAPI).
 * Every page reads from src/data/mock.ts today. To go live, implement these calls
 * and swap the mock imports for them (or wrap them in React Query / SWR).
 *
 * Suggested endpoints, matching the backend workflows:
 *   GET  /api/kpis?period=today|7d|30d
 *   GET  /api/live-calls                (or a WebSocket: /ws/live for transcripts)
 *   GET  /api/approvals                 POST /api/approvals/:id/decision { decision: 'ok'|'no', note? }
 *   GET  /api/conversations?channel=&department=&urgency=&status=
 *   GET  /api/tickets                   PATCH /api/tickets/:id { stage }
 *   GET  /api/rent-reminders            POST /api/rent-reminders/follow-up
 *   GET  /api/leads                     PATCH /api/leads/:id { stage }
 *   GET  /api/properties, /api/units, /api/vendors, /api/reports?range=30d
 *   POST /api/ask { question }          -> { text, sources, action? }
 */
const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000';

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} on ${path}`);
  return res.json() as Promise<T>;
}

export const decideApproval = (id: string, decision: 'ok' | 'no', note?: string) =>
  api(`/api/approvals/${id}/decision`, { method: 'POST', body: JSON.stringify({ decision, note }) });
