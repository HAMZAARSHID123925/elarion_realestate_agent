"use client";

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return (
    <section role="alert" className="rounded-lg border bg-surface p-6">
      <h1 className="text-xl font-semibold">The workspace could not load</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        Try again to reload this preview.
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-5 min-h-11 rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground hover:brightness-95"
      >
        Try again
      </button>
    </section>
  );
}
