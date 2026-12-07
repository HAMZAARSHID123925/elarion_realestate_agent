import Link from "next/link";
export default function BillingUnavailable() {
  return (
    <main className="mx-auto max-w-xl space-y-5 p-8">
      <h1 className="text-3xl font-semibold">
        Billing access is not activated
      </h1>
      <p>
        No customer financial records loaded. Approved financial permissions,
        payer/numbering policies, trusted RLS/audit integration and separate
        migration activation are required.
      </p>
      <Link href="/billing-demo" className="underline">
        Open synthetic billing demo
      </Link>
    </main>
  );
}
