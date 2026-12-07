import { fastapiGet } from "@/lib/api/fastapi";
import type {
  DashboardMetrics,
  OverviewDashboard,
  PropertyDashboardResponse,
} from "@/lib/api/types";
import {
  LiveOverview,
  type Section,
} from "@/components/workspace/live-overview";

export const metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

async function load<T>(promise: Promise<T>): Promise<Section<T>> {
  try {
    return { data: await promise };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Failed to load data.",
    };
  }
}

export default async function DashboardPage() {
  const [metrics, overview, properties] = await Promise.all([
    load(fastapiGet<DashboardMetrics>("/api/v1/dashboard/metrics")),
    load(fastapiGet<OverviewDashboard>("/api/v1/dashboard/overview")),
    load(
      fastapiGet<PropertyDashboardResponse>(
        "/api/v1/properties/dashboard?limit=50",
      ).then((r) => r.items),
    ),
  ]);
  return (
    <LiveOverview
      metrics={metrics}
      overview={overview}
      properties={properties}
    />
  );
}
