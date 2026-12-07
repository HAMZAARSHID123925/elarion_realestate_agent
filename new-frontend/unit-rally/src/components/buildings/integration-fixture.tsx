"use client";
import { useState } from "react";
import {
  createBuildingContractFixture,
  fixtureCompanyId,
} from "@/lib/demo/building-contract-repository";
import { PersistentBuildingsWorkspace } from "./persistent-workspace";
import type { EntityKind } from "@/lib/buildings/contracts";
import { AppShell } from "@/components/layout/app-shell";
export function BuildingIntegrationFixture({
  kind = "building",
  propertyId = "",
}: {
  kind?: EntityKind;
  propertyId?: string;
}) {
  const [transport] = useState(createBuildingContractFixture);
  return (
    <AppShell>
      <div
        role="note"
        className="border-b bg-surface-muted p-4 text-center font-semibold"
      >
        DEMO ONLY · Synthetic Pakistani buildings · All changes reset on refresh
        · No database or authorization
      </div>
      <PersistentBuildingsWorkspace
        companyId={fixtureCompanyId}
        transport={transport}
        initialKind={kind}
        initialPropertyId={propertyId}
        demo
        embedded
      />
    </AppShell>
  );
}
