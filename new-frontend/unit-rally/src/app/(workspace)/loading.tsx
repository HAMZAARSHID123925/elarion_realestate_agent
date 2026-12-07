export default function WorkspaceLoading() {
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <span className="sr-only">Loading workspace</span>
      <div
        aria-hidden="true"
        className="h-9 w-56 rounded-md bg-surface-muted motion-safe:animate-pulse"
      />
      <div
        aria-hidden="true"
        className="h-80 rounded-lg border bg-surface motion-safe:animate-pulse"
      />
    </div>
  );
}
