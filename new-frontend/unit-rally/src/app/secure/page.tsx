import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/server/auth/runtime";
import { resolvePrincipal } from "@/server/auth/session-contract";
import { LogoutButton } from "@/components/auth/logout-button";
export const dynamic = "force-dynamic";
export default async function SecurePage() {
  const auth = getAuth();
  if (!auth) redirect("/login");
  try {
    await resolvePrincipal(
      (input) => auth.api.getSession(input),
      await headers(),
    );
  } catch {
    redirect("/login");
  }
  // Authentication alone never unlocks company data or navigation.
  return (
    <main className="mx-auto max-w-lg p-8">
      <h1 className="text-2xl font-semibold">Company access required</h1>
      <p className="mt-4">
        Enter the company reference supplied by your administrator. Access is
        verified before any company data is loaded.
      </p>
      <form action="/secure/access" method="get" className="my-6 space-y-3">
        <label className="block">
          Company reference
          <input
            name="companyId"
            required
            pattern="[0-9a-fA-F-]{36}"
            className="mt-2 block w-full rounded-lg border p-3"
            autoComplete="off"
          />
        </label>
        <button
          className="rounded-lg bg-primary px-4 py-3 text-primary-foreground"
          type="submit"
        >
          Open authorized workspace
        </button>
      </form>
      <LogoutButton />
    </main>
  );
}
