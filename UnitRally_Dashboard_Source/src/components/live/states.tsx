/**
 * Loading / error / empty states shared by every page connected to FastAPI.
 * Each section of a page gets its own ApiState, so one failing endpoint
 * shows its own error and Retry button and the rest of the page still works.
 */
import { AlertTriangle, RefreshCw } from 'lucide-react';
import type { ApiState } from '@/lib/api/useApi';
import { cn } from '@/lib/utils';

export type Section<T> = ApiState<T> & { reload: () => void };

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

export function Skeleton({ className, dark }: { className?: string; dark?: boolean }) {
  return <div aria-hidden="true" className={cn('animate-pulse rounded-md', dark ? 'bg-white/10' : 'bg-sunken', className)} />;
}

/** Inline error for a failed action (save, approve…), with a dismiss button. */
export function ActionError({ error, onDismiss }: { error: string; onDismiss: () => void }) {
  return (
    <div role="alert" className="flex items-start justify-between gap-3 rounded-md border border-bad/40 bg-bad/5 p-3 text-body-sm">
      <span className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-bad" />{error}</span>
      <button type="button" onClick={onDismiss} className="text-label-sm text-muted underline">Dismiss</button>
    </div>
  );
}

/** Relative time like "5 min ago" for ISO timestamps from the backend. */
export function ago(iso: string | null | undefined): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '—';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d < 30 ? `${d} d ago` : new Date(iso).toLocaleDateString();
}
