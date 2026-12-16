/**
 * P11-3: the assistant's name and tone per company (live data).
 *   GET /api/v1/assistant/persona               any signed-in role
 *   PUT /api/v1/assistant/persona/{company_id}  admin only
 */
import { Bot } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPut } from '@/lib/api/client';
import { useAuth } from '@/lib/auth';
import { Badge } from '@/components/ui';

type Persona = { company_id: string; name: string; assistant_name: string | null; assistant_tone: string; greeting_preview: string };
type Tone = { value: string; description: string };

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function CompanyRow({ p, tones, canEdit, onSaved }: { p: Persona; tones: Tone[]; canEdit: boolean; onSaved: (p: Persona) => void }) {
  const [name, setName] = useState(p.assistant_name ?? '');
  const [tone, setTone] = useState(p.assistant_tone);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setName(p.assistant_name ?? ''); setTone(p.assistant_tone); }, [p.assistant_name, p.assistant_tone]);
  const changed = name.trim() !== (p.assistant_name ?? '') || tone !== p.assistant_tone;

  async function save() {
    setBusy(true);
    try {
      const saved = await apiPut<Persona>(`/api/v1/assistant/persona/${p.company_id}`, { assistant_name: name.trim() || null, assistant_tone: tone });
      onSaved(saved);
      toast.success(`Saved: ${saved.assistant_name || 'no name'} for ${saved.name}`);
    } catch (e) {
      toast.error(`Not saved: ${errText(e)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border border-line p-3">
      <p className="text-label-md">{p.name}</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor={`an-${p.company_id}`} className="label">Assistant name</label>
          <input id={`an-${p.company_id}`} className="input mt-1" value={name} maxLength={30} placeholder="e.g. Ava" disabled={!canEdit}
            onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label htmlFor={`at-${p.company_id}`} className="label">Tone</label>
          <select id={`at-${p.company_id}`} className="input mt-1" value={tone} disabled={!canEdit} onChange={(e) => setTone(e.target.value)}>
            {tones.map((t) => <option key={t.value} value={t.value}>{t.value.charAt(0).toUpperCase() + t.value.slice(1)}</option>)}
          </select>
        </div>
      </div>
      <p className="text-body-sm text-muted">{tones.find((t) => t.value === tone)?.description}</p>
      <p className="rounded-md bg-sunken p-2 text-body-sm"><span className="text-muted">Greets a tenant like: </span>{p.greeting_preview}</p>
      {canEdit && (
        <div className="flex justify-end">
          <button type="button" className="btn-primary" disabled={!changed || busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      )}
    </div>
  );
}

export default function AssistantPersona() {
  const { can } = useAuth();
  const canEdit = can('admin');
  const [rows, setRows] = useState<Persona[] | null>(null);
  const [tones, setTones] = useState<Tone[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiGet<{ companies: Persona[]; tones: Tone[] }>('/api/v1/assistant/persona')
      .then((d) => { setRows(d.companies); setTones(d.tones); })
      .catch((e) => setError(errText(e)));
  }, []);

  return (
    <div className="card flex flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-headline-md"><Bot className="h-5 w-5" /> Assistant</h2>
          <p className="text-body-sm text-muted">The name and tone your tenants hear on WhatsApp, calls and email.</p>
        </div>
        <Badge tone="ok">Live</Badge>
      </div>
      {error && <p className="text-body-sm text-bad">Couldn't load the assistant settings: {error}</p>}
      {!error && rows === null && <p className="text-body-sm text-muted">Loading…</p>}
      {!canEdit && rows && <p className="text-body-sm text-muted">Only an admin can change these.</p>}
      {rows?.map((p) => (
        <CompanyRow key={p.company_id} p={p} tones={tones} canEdit={canEdit}
          onSaved={(saved) => setRows((r) => r?.map((x) => (x.company_id === saved.company_id ? saved : x)) ?? null)} />
      ))}
    </div>
  );
}
