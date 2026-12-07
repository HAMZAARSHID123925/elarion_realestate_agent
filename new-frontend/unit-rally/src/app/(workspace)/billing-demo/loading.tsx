export default function BillingLoading() {
  return (
    <div role="status" aria-live="polite" className="space-y-4 p-8">
      <p>Loading billing workspace…</p>
      <div
        aria-hidden="true"
        className="h-24 animate-pulse rounded-2xl bg-surface-muted motion-reduce:animate-none"
      />
    </div>
  );
}
