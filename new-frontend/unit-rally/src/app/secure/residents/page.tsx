import Link from "next/link";
export default function ResidentsAccess() {
  return (
    <main className="mx-auto max-w-xl space-y-5 p-8">
      <h1 className="text-3xl font-semibold">
        Resident access is not activated
      </h1>
      <p>
        No customer records have been loaded. Verified Phase 1 login, reviewed
        Phase 2 permissions, RLS and migration activation are required. Demo
        records are isolated from this route.
      </p>
      <Link className="underline" href="/residents-demo">
        Open synthetic residents demo
      </Link>
    </main>
  );
}
