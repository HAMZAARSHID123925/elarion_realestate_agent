"use client";
import { useMemo, useState } from "react";
import {
  createStaffFixture,
  staffFixtureIds,
  type FixturePersona,
} from "@/lib/demo/staff-fixture";
import { fixtureCompanyId } from "@/lib/demo/building-contract-repository";
import { StaffWorkspace, RoleDashboard } from "./workspace";
import { controlClass, Button } from "@/components/ui/demo-controls";
export function OperationsFixture({
  start = "staff",
}: {
  start?: "staff" | "dashboard";
}) {
  const [persona, setPersona] = useState<FixturePersona>("admin"),
    [screen, setScreen] = useState(start);
  const transport = useMemo(() => createStaffFixture(persona), [persona]);
  return (
    <div className="space-y-6">
      <div
        role="note"
        className="rounded-lg border bg-surface-muted p-4 text-sm"
      >
        <strong>
          DEMO ONLY — synthetic permission fixtures, not approved role defaults.
        </strong>
        <p>
          No customer data, login or email. Refresh/persona change resets all
          demo changes.
        </p>
        <p>
          Exact synthetic target reference:{" "}
          <code className="break-all">{staffFixtureIds.target}</code>
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label>
          Permission fixture
          <select
            className={controlClass}
            value={persona}
            onChange={(e) => {
              setPersona(e.target.value as FixturePersona);
              if (e.target.value === "restricted") setScreen("dashboard");
            }}
          >
            <option value="admin">Company Admin fixture</option>
            <option value="manager">Delegated Manager fixture</option>
            <option value="restricted">Restricted staff fixture</option>
          </select>
        </label>
        <Button onClick={() => setScreen("dashboard")}>Dashboard</Button>
        {persona !== "restricted" && (
          <Button onClick={() => setScreen("staff")}>Staff access</Button>
        )}
      </div>
      <div key={`${persona}:${screen}`}>
        {screen === "dashboard" ? (
          <RoleDashboard
            companyId={fixtureCompanyId}
            view={persona === "admin" ? "executive" : "property"}
            transport={transport}
            demo
          />
        ) : (
          <StaffWorkspace
            companyId={fixtureCompanyId}
            delegated={persona === "manager"}
            propertyId={
              persona === "manager"
                ? "30000000-0000-4000-8000-000000000002"
                : ""
            }
            transport={transport}
            demo
          />
        )}
      </div>
    </div>
  );
}
