import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { getOnboardingRuntime } from "@/server/auth/onboarding-runtime";
import { resolvePrincipal } from "@/server/auth/session-contract";
import { LogoutButton } from "@/components/auth/logout-button";
import { AppShell } from "@/components/layout/app-shell";
import { workspaceNavigation } from "@/lib/workspace-navigation";
export const dynamic = "force-dynamic";
export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<{ companyId?: string }>;
}) {
  const runtime = getOnboardingRuntime();
  if (!runtime) redirect("/login");
  const parsed = z.uuid().safeParse((await searchParams).companyId);
  if (!parsed.success)
    return (
      <main className="mx-auto max-w-lg space-y-4 p-8">
        <h1 className="text-2xl font-semibold">Company access required</h1>
        <p>Open the company reference supplied by your administrator.</p>
        <Link href="/activate" className="text-primary underline">
          Review invited access
        </Link>
      </main>
    );
  let principal;
  try {
    principal = await resolvePrincipal(runtime.readSession, await headers());
  } catch {
    redirect("/login");
  }
  let access;
  try {
    access = await runtime.access(principal, parsed.data);
  } catch {
    return (
      <main className="mx-auto max-w-lg space-y-4 p-8">
        <h1 className="text-2xl font-semibold">Access unavailable</h1>
        <p>
          Your company access may be expired, suspended or revoked. Contact your
          administrator.
        </p>
        <LogoutButton />
      </main>
    );
  }
  const admin = access.scopes.some(
    (s) => s.propertyId === null && s.permission === "company.members.manage",
  );
  const properties = [
    ...new Map(
      access.scopes
        .filter((s) => s.propertyId !== null)
        .map((s) => [s.propertyId, s.propertyName]),
    ).entries(),
  ];
  return (
    <AppShell
      companyName={access.companyName}
      navigation={workspaceNavigation(access)}
    >
      <section className="mx-auto max-w-xl space-y-5 p-8">
        <p className="font-semibold text-primary">UnitRally</p>
        <h1 className="text-2xl font-semibold">{access.companyName}</h1>
        <h2 className="font-semibold">Your authorized access</h2>
        {admin && (
          <p>Company administration is assigned to your current membership.</p>
        )}
        {properties.length > 0 && (
          <ul className="space-y-2">
            {properties.map(([id, name]) => (
              <li key={id}>{name}</li>
            ))}
          </ul>
        )}
        {access.scopes.length === 0 && (
          <p>Your membership has no currently effective permissions.</p>
        )}
        <nav aria-label="Authorized workspaces" className="flex flex-col gap-3">
          {workspaceNavigation(access)
            .slice(1)
            .map((link) => (
              <Link
                key={link.href}
                className="text-primary underline"
                href={link.href}
              >
                {link.label}
              </Link>
            ))}
        </nav>
        <p>
          Prepared workspaces retain separate security activation and
          current-scope checks.
        </p>
        <Link href="/activate" className="text-primary underline">
          Review another invitation
        </Link>
        <LogoutButton />
      </section>
    </AppShell>
  );
}
