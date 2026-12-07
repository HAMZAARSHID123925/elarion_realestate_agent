import { OccupancyDemoProvider } from "@/components/occupancy/demo-provider";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { DemoBuildingsProvider } from "@/components/buildings/demo-provider";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <DemoBuildingsProvider>
      <OccupancyDemoProvider>
        <AppShell>{children}</AppShell>
      </OccupancyDemoProvider>
    </DemoBuildingsProvider>
  );
}
