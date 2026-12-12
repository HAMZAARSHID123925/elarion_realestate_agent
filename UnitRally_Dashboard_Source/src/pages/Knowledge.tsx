/**
 * Knowledge base: live from FastAPI (P6-5).
 *   GET    /api/v1/knowledge/companies               companies and their document counts
 *   GET    /api/v1/knowledge/documents?company_id=   one company's documents
 *   GET    /api/v1/knowledge/documents/{id}          one document's text
 *   POST   /api/v1/knowledge/documents               upload or replace (admin; ingested before it returns)
 *   DELETE /api/v1/knowledge/documents/{id}          delete (admin)
 * Tenants' questions are answered only from their own company's documents.
 */
import { BookOpen, FileText, RefreshCw, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPost } from '@/lib/api/client';
import { useApi } from '@/lib/api/useApi';
import { ago, SectionError, Skeleton } from '@/components/live/states';
import { Badge, Modal, Page, PageHeader, Reveal, type Tone } from '@/components/ui';

type Company = { company_id: string; name: string; currency: string; documents: number; chunks: number; namespace: string };
type Doc = {
  doc_id: number; company_id: string; title: string; filename: string; size_bytes: number | null; version: number;
  chunk_count: number; status: 'READY' | 'INGESTING' | 'FAILED'; error: string | null; uploaded_by: string | null;
  created_at: string; updated_at: string;
};
const MAX_BYTES = 1_500_000;
const UPLOAD_TIMEOUT_MS = 120_000;
const STATUS: Record<Doc['status'], [string, Tone]> = { READY: ['In use', 'ok'], INGESTING: ['Processing', 'warn'], FAILED: ['Failed', 'bad'] };

const errText = (e: unknown) => (e instanceof Error ? e.message.replace(/^Backend returned \d+: /, '') : 'Something went wrong.');
const size = (n: number | null) => (n == null ? '' : n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(new Error('The file could not be read.'));
    r.readAsDataURL(file);
  });
}

function checkFile(file: File): string | null {
  if (!/\.(txt|pdf)$/i.test(file.name)) return 'Upload a .txt or .pdf file.';
  if (file.size === 0) return 'The file is empty.';
  if (file.size > MAX_BYTES) return 'The file is larger than 1.5 MB. Split it into smaller documents.';
  return null;
}

function DocRow({ d, canEdit, onView, onReplace, onDelete, busy }: {
  d: Doc; canEdit: boolean; busy: boolean; onView: () => void; onReplace: (f: File) => void; onDelete: () => void;
}) {
  const pick = useRef<HTMLInputElement>(null);
  const [label, tone] = STATUS[d.status];
  return (
    <li className="flex flex-col gap-2 rounded-md border border-line bg-card p-3 sm:flex-row sm:items-center" data-testid="doc-row">
      <FileText className="hidden h-5 w-5 shrink-0 text-muted sm:block" />
      <div className="min-w-0 flex-1">
        <p className="text-label-md">{d.title}</p>
        <p className="text-body-sm text-muted">{d.filename} · {size(d.size_bytes)} · {d.chunk_count} section{d.chunk_count === 1 ? '' : 's'}
          {d.version > 1 ? ` · version ${d.version}` : ''} · updated {ago(d.updated_at)}{d.uploaded_by ? ` by ${d.uploaded_by.replace(/^\w+:/, '')}` : ''}</p>
        {d.error && <p className="text-label-sm text-bad">{d.error}</p>}
      </div>
      <Badge tone={tone}>{label}</Badge>
      <div className="flex gap-1.5">
        <button type="button" className="btn-ghost min-h-[34px]" onClick={onView}>View</button>
        {canEdit && <>
          <input ref={pick} type="file" accept=".txt,.pdf" className="hidden" aria-label={`Replace ${d.filename}`}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onReplace(f); }} />
          <button type="button" className="btn-ghost min-h-[34px]" disabled={busy} onClick={() => pick.current?.click()}><RefreshCw className="h-4 w-4" />Replace</button>
          <button type="button" className="btn-quiet min-h-[34px]" disabled={busy} aria-label={`Delete ${d.title}`} onClick={onDelete}><Trash2 className="h-4 w-4" /></button>
        </>}
      </div>
    </li>
  );
}

export default function Knowledge() {
  const cos = useApi(() => apiGet<{ companies: Company[]; can_edit: boolean }>('/api/v1/knowledge/companies'));
  const [company, setCompany] = useState<string>('');
  useEffect(() => {
    if (!company && cos.data?.companies.length) setCompany(cos.data.companies[0].company_id);
  }, [cos.data, company]);
  const docs = useApi(() => (company ? apiGet<{ documents: Doc[]; can_edit: boolean; namespace: string }>(
    `/api/v1/knowledge/documents?company_id=${encodeURIComponent(company)}`) : Promise.resolve(null)), [company]);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState<(Doc & { content?: string }) | null>(null);
  const [deleting, setDeleting] = useState<Doc | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const canEdit = !!cos.data?.can_edit;
  const co = cos.data?.companies.find((c) => c.company_id === company);

  async function upload(f: File, replace?: Doc) {
    const problem = checkFile(f);
    if (problem) { toast.error(problem); return; }
    setBusy(true);
    try {
      const out = await apiPost<{ document: Doc; replaced: boolean }>('/api/v1/knowledge/documents', {
        company_id: company, filename: f.name, content_base64: await toBase64(f), replace_doc_id: replace?.doc_id ?? null,
      }, UPLOAD_TIMEOUT_MS);
      toast.success(`${out.replaced ? 'Replaced' : 'Added'} “${out.document.title}”: ${out.document.chunk_count} sections are now used to answer ${co?.name ?? company} tenants.`);
      setFile(null);
      docs.reload(); cos.reload();
    } catch (e) { toast.error(`Couldn’t upload ${f.name}. ${errText(e)}`); } finally { setBusy(false); }
  }

  async function remove(d: Doc) {
    setBusy(true);
    try {
      await apiDelete(`/api/v1/knowledge/documents/${d.doc_id}?company_id=${encodeURIComponent(d.company_id)}`);
      toast.success(`Deleted “${d.title}”. The AI no longer uses it.`);
      setDeleting(null); docs.reload(); cos.reload();
    } catch (e) { toast.error(`Couldn’t delete it. ${errText(e)}`); } finally { setBusy(false); }
  }

  async function view(d: Doc) {
    try { setViewing(await apiGet<Doc & { content: string }>(`/api/v1/knowledge/documents/${d.doc_id}`)); }
    catch (e) { toast.error(`Couldn’t open it. ${errText(e)}`); }
  }

  return (
    <Page>
      <Reveal><PageHeader title="Knowledge base" subtitle="The policy documents the AI answers tenants from. Each company’s tenants get answers only from that company’s documents; if the answer isn’t in them, the AI hands the question to your team." /></Reveal>
      {cos.status === 'error' && <SectionError what="companies" error={cos.error} onRetry={cos.reload} />}
      {cos.status === 'loading' && <Skeleton className="h-24" />}
      {cos.data && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_380px]">
          <Reveal className="card flex flex-col gap-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-headline-md"><BookOpen className="h-5 w-5" />Documents</h2>
              <label className="flex items-center gap-2 text-body-sm"><span className="text-muted">Company</span>
                <select className="input min-h-[36px] w-auto py-0" value={company} onChange={(e) => setCompany(e.target.value)} aria-label="Company">
                  {cos.data.companies.map((c) => <option key={c.company_id} value={c.company_id}>{c.name} ({c.documents})</option>)}
                </select>
              </label>
            </div>
            {docs.status === 'error' && <SectionError what="documents" error={docs.error} onRetry={docs.reload} />}
            {docs.status === 'loading' && <Skeleton className="h-32" />}
            {docs.status === 'ok' && docs.data && (docs.data.documents.length === 0
              ? <p className="rounded-md border border-dashed border-line p-4 text-body-sm text-muted" data-testid="no-docs">
                  No documents yet for {co?.name}. Until you add some, the AI tells these tenants their question has been passed to your team.</p>
              : <ul className="flex flex-col gap-2">{docs.data.documents.map((d) => (
                  <DocRow key={d.doc_id} d={d} canEdit={canEdit} busy={busy} onView={() => void view(d)}
                    onReplace={(f) => void upload(f, d)} onDelete={() => setDeleting(d)} />))}</ul>)}
          </Reveal>

          <div className="flex flex-col gap-5">
            {canEdit ? (
              <Reveal className="card flex flex-col gap-3 p-5" data-testid="upload">
                <h2 className="text-headline-md">Add a document</h2>
                <p className="text-body-sm text-muted">A .txt or .pdf file up to 1.5 MB with selectable text (scanned PDFs can’t be read). It is used for {co?.name} tenants as soon as the upload finishes. A file with the same name replaces the old one.</p>
                <input type="file" accept=".txt,.pdf" aria-label="Choose a document" className="text-body-sm"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                {file && checkFile(file) && <p className="text-label-sm text-bad">{checkFile(file)}</p>}
                <button type="button" className="btn-primary self-start" disabled={!file || !!checkFile(file) || busy || !company}
                  onClick={() => file && void upload(file)}><Upload className="h-4 w-4" />{busy ? 'Uploading and processing…' : 'Upload'}</button>
              </Reveal>
            ) : (
              <Reveal className="card p-5"><p className="text-body-sm text-muted" data-testid="read-only">Only admins can add, replace or delete documents.</p></Reveal>
            )}
          </div>
        </div>
      )}

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.title ?? ''} wide>
        <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap text-body-sm">{viewing?.content}</pre>
      </Modal>
      <Modal open={!!deleting} onClose={() => setDeleting(null)} title="Delete this document?">
        <p className="text-body-sm">“{deleting?.title}” will no longer be used to answer {co?.name} tenants. Questions it covered will be handed to your team.</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={() => setDeleting(null)}>Cancel</button>
          <button type="button" className="btn bg-bad text-white hover:bg-bad/90" disabled={busy} onClick={() => deleting && void remove(deleting)}>Delete</button>
        </div>
      </Modal>
    </Page>
  );
}
