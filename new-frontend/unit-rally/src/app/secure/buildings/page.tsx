import Link from "next/link";
import { headers } from "next/headers";
import { z } from "zod";
import { getAuth } from "@/server/auth/runtime";
import { resolvePrincipal } from "@/server/auth/session-contract";
import { getBuildingRepository } from "@/server/buildings/runtime";
import { PersistentBuildingsWorkspace } from "@/components/buildings/persistent-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { readWorkspaceAccess } from "@/server/auth/workspace-access";
import { workspaceNavigation } from "@/lib/workspace-navigation";
export const dynamic = "force-dynamic";
export default async function BuildingPage({
  searchParams,
}: {
  searchParams: Promise<{
    companyId?: string;
    propertyId?: string;
    kind?: string;
  }>;
}) {
  const auth = getAuth();
  const params = await searchParams;
  const selection = z.uuid().safeParse(params.companyId);
  let available = false;
  if (auth && selection.success) {
    try {
      const principal = await resolvePrincipal(
        (input) => auth.api.getSession(input),
        await headers(),
      );
      available = getBuildingRepository(principal) !== null;
    } catch {
      /* No company data on failure. */
    }
  }
  if (!available || !selection.success)
    return (
      <main className="mx-auto max-w-lg space-y-4 p-8">
        <h1 className="text-2xl font-semibold">
          Persistent building access is not activated
        </h1>
        <p>
          Verified login, company access and the reviewed building security
          package must be activated first. No customer records have been loaded.
        </p>
        <Link href="/buildings" className="text-primary underline">
          Open the separate demo workspace
        </Link>
      </main>
    );
  const access = await readWorkspaceAccess(selection.data);
  if (!access)
    return (
      <main className="p-8">
        <h1>Access unavailable</h1>
        <p>Your current company access could not be verified.</p>
        <Link href="/secure">Choose company access</Link>
      </main>
    );
  const kind = z
    .enum(["building", "block", "floor", "unit"])
    .safeParse(params.kind);
  const property = z.uuid().safeParse(params.propertyId);
  return (
    <AppShell
      companyName={access.companyName}
      navigation={workspaceNavigation(access)}
    >
      <PersistentBuildingsWorkspace
        key={`${selection.data}:${params.kind}:${params.propertyId}`}
        embedded
        companyId={selection.data}
        initialKind={kind.success ? kind.data : "building"}
        initialPropertyId={property.success ? property.data : ""}
      />
    </AppShell>
  );
}
