/**
 * Live count of pending approvals for the sidebar / mobile badges.
 * One shared poll (every 60 s while something is subscribed) over GET /api/v1/approvals.
 * On error the count is null and badges hide, so nothing fake is ever shown.
 */
import { useEffect, useState } from 'react';
import { apiGet } from './client';
import type { ApprovalsQueue } from './types';

const POLL_MS = 60_000;
let count: number | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<(n: number | null) => void>();

let inFlight: Promise<void> | null = null;

/** Refreshes the shared count; concurrent callers share one request. */
export function refreshApprovalCount(): Promise<void> {
  inFlight ??= (async () => {
    try {
      const q = await apiGet<ApprovalsQueue>('/api/v1/approvals');
      count = q.total;
    } catch {
      count = null;
    } finally {
      inFlight = null;
    }
    listeners.forEach((l) => l(count));
  })();
  return inFlight;
}

/** Lets the Approvals page publish a count it already loaded, without another request. */
export function setApprovalCount(n: number | null) {
  count = n;
  listeners.forEach((l) => l(count));
}

export function useApprovalCount(enabled: boolean): number | null {
  const [n, setN] = useState<number | null>(count);
  useEffect(() => {
    if (!enabled) return;
    listeners.add(setN);
    if (listeners.size === 1) {
      void refreshApprovalCount();
      timer = setInterval(() => void refreshApprovalCount(), POLL_MS);
    }
    return () => {
      listeners.delete(setN);
      if (listeners.size === 0 && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
  }, [enabled]);
  return enabled ? n : null;
}
