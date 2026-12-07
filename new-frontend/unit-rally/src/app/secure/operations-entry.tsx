import Link from "next/link";
import { headers } from "next/headers";
import { getAuth } from "@/server/auth/runtime";
import { getStaffRuntime } from "@/server/staff/runtime";
import { resolvePrincipal } from "@/server/auth/session-contract";
import { uuid } from "@/lib/staff/contracts";
import { AppShell } from "@/components/layout/app-shell";
import { StaffWorkspace, RoleDashboard } from "@/components/staff/workspace";
import { readWorkspaceAccess } from "@/server/auth/workspace-access";
import { workspaceNavigation } from "@/lib/workspace-navigation";
export async function SecureOperationsEntry({
  search,
  screen,
}: {
  search: {
    companyId?: string;
    propertyId?: string;
    delegated?: string;
    view?: string;
  };
  screen: "staff" | "dashboard";
}) {
  const company = uuid.safeParse(search.companyId),
    property = search.propertyId ? uuid.safeParse(search.propertyId) : null,
    auth = getAuth();
  let available = false;
  if (auth && company.success && (!property || property.success)) {
    try {
      const principal = await resolvePrincipal(
        (q) => auth.api.getSession(q),
        await headers(),
      );
      available = getStaffRuntime(principal) !== null;
    } catch {
      /* No protected data on failure. */
    }
  }
  if (!available || !company.success)
    return (
      <main className="mx-auto max-w-lg space-y-4 p-8">
        <h1 className="text-2xl font-semibold">
          Staff and dashboard activation pending
        </h1>
        <p>
          Verified authentication, scoped grants and the separately reviewed
          database package must be activated. No customer records were loaded.
        </p>
        <Link
          className="text-primary underline"
          href={screen === "staff" ? "/staff-demo" : "/operations-demo"}
        >
          Open the separate synthetic fixture
        </Link>
      </main>
    );
  const access = await readWorkspaceAccess(company.data);
  if (!access)
    return (
      <main className="p-8">
        <h1>Access unavailable</h1>
        <p>Your current company access could not be verified.</p>
        <Link href="/secure">Choose company access</Link>
      </main>
    );
  return (
    <AppShell
      companyName={access.companyName}
      navigation={workspaceNavigation(access)}
    >
      {screen === "staff" ? (
        <StaffWorkspace
          key={`${company.data}:${search.propertyId}:${search.delegated}`}
          companyId={company.data}
          propertyId={property?.success ? property.data : ""}
          delegated={search.delegated === "true"}
        />
      ) : (
        <RoleDashboard
          key={`${company.data}:${search.view}`}
          companyId={company.data}
          view={search.view === "executive" ? "executive" : "property"}
        />
      )}
    </AppShell>
  );
}
