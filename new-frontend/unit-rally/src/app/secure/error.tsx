"use client";
import Link from "next/link";
export default function SecureWorkspaceError({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-xl space-y-4 p-8">
      <h1 className="text-2xl font-semibold">Workspace unavailable</h1>
      <p role="alert">
        Your company workspace could not be loaded. No demonstration data has
        been substituted. Retry the read or sign in again; reconcile any
        unconfirmed changes before resubmitting.
      </p>
      <button onClick={reset} className="rounded-lg border px-4 py-3">
        Retry workspace read
      </button>
      <Link className="block underline" href="/login">
        Sign in again
      </Link>
    </main>
  );
}
