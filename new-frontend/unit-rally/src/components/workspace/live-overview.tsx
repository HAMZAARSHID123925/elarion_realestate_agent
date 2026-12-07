"use client";
import { useState } from "react";
import {
  Bot,
  Building2,
  CircleAlert,
  FileText,
  Search,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import { Metric } from "@/components/workspace/portfolio";
import { EmptyState, controlClass } from "@/components/ui/demo-controls";
import type {
  DashboardMetrics,
  OverviewDashboard,
  PropertyDashboardCard,
} from "@/lib/api/types";

export type Section<T> = { data: T } | { error: string };

function SectionError({ error }: { error: string }) {
  return (
    <p
      role="alert"
      className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
    >
      {error}
    </p>
  );
}

const severityTone: Record<string, string> = {
  high: "bg-red-50 text-red-800",
  critical: "bg-red-50 text-red-800",
  medium: "bg-amber-50 text-amber-800",
  low: "bg-surface-muted text-muted-foreground",
};

const money = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

export function LiveOverview({
  metrics,
  overview,
  properties,
}: {
  metrics: Section<DashboardMetrics>;
  overview: Section<OverviewDashboard>;
  properties: Section<PropertyDashboardCard[]>;
}) {
  const [query, setQuery] = useState("");
  const q = query.toLowerCase();
  const visible =
    "data" in properties
      ? properties.data.filter((p) =>
          [p.title, p.address, p.city, p.property_type]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(q),
        )
      : [];

  return (
    <div className="space-y-6">
      <header className="mb-7">
        <p className="mb-2 text-[11px] font-semibold tracking-[.12em] text-muted-foreground uppercase">
          UnitRally / Live data
        </p>
        <h1 className="text-3xl font-semibold">Overview</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Live figures from the Elarion backend.
        </p>
      </header>

      <section
        aria-label="Portfolio metrics"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
      >
        {"error" in metrics ? (
          <div className="sm:col-span-2 xl:col-span-3">
            <SectionError error={metrics.error} />
          </div>
        ) : (
          <>
            <Metric
              title="Total Properties"
              value={metrics.data.total_properties}
              note="Registered properties"
              icon={<Building2 className="size-4" />}
            />
            <Metric
              title="Total Tenants"
              value={metrics.data.total_tenants}
              note="Tenants on record"
              icon={<Users className="size-4" />}
            />
            <Metric
              title="Active Leases"
              value={metrics.data.active_leases}
              note="Currently active"
              icon={<FileText className="size-4" />}
            />
            <Metric
              title="Open Maintenance"
              value={metrics.data.open_maintenance_tickets}
              note="Tickets not yet closed"
              icon={<Wrench className="size-4" />}
            />
            <Metric
              title="Open Escalations"
              value={metrics.data.open_escalations}
              note="Waiting for a human"
              icon={<CircleAlert className="size-4" />}
            />
            <Metric
              title="Outstanding Rent"
              value={money.format(metrics.data.outstanding_rent)}
              note="Unpaid rent across tenants"
              icon={<Wallet className="size-4" />}
            />
          </>
        )}
      </section>

      {"data" in overview && (
        <section
          aria-label="AI agent metrics"
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <Metric
            title="Conversations"
            value={overview.data.stats.conversations ?? 0}
            note="Handled by the agent"
            icon={<Bot className="size-4" />}
          />
          <Metric
            title="AI Resolved"
            value={overview.data.stats.ai_resolved ?? 0}
            note="Closed without a human"
            icon={<Bot className="size-4" />}
          />
          <Metric
            title="Human Escalations"
            value={overview.data.stats.human_escalations ?? 0}
            note="Handed to staff"
            icon={<CircleAlert className="size-4" />}
          />
          <Metric
            title="Automation Rate"
            value={`${Math.round(Number(overview.data.stats.automation_rate ?? 0))}%`}
            note="Share resolved by AI"
            icon={<Bot className="size-4" />}
          />
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-4 p-5">
          <h2 className="text-lg font-semibold">
            Your Properties{" "}
            {"data" in properties && (
              <span className="ml-2 rounded-md bg-surface-muted px-2 py-1 text-xs font-medium">
                {properties.data.length} total
              </span>
            )}
          </h2>
          <label className="relative">
            <span className="sr-only">Search properties</span>
            <Search
              aria-hidden="true"
              className="absolute top-3.5 left-3 size-4 text-muted-foreground"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={controlClass + " pl-9"}
              placeholder="Filter properties..."
            />
          </label>
        </div>
        {"error" in properties ? (
          <div className="p-5 pt-0">
            <SectionError error={properties.error} />
          </div>
        ) : visible.length === 0 ? (
          <div className="p-5 pt-0">
            <EmptyState
              title={
                properties.data.length
                  ? "No matching properties"
                  : "No properties yet"
              }
            >
              {properties.data.length
                ? "Try a different name, city or address."
                : "Properties added in the backend will appear here."}
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <caption className="sr-only">Properties from the backend</caption>
              <thead>
                <tr>
                  <th>Property</th>
                  <th>Location</th>
                  <th>Type</th>
                  <th>Units</th>
                  <th>Conversations</th>
                  <th>Maintenance</th>
                  <th>Escalations</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => (
                  <tr key={p.property_id}>
                    <td className="font-medium">{p.title || p.property_id}</td>
                    <td className="max-w-56 text-muted-foreground">
                      {[p.address, p.city].filter(Boolean).join(", ")}
                    </td>
                    <td>{p.property_type ?? "-"}</td>
                    <td>{p.units_count}</td>
                    <td>{p.conversations_count}</td>
                    <td>{p.maintenance_count}</td>
                    <td>{p.escalations_count}</td>
                    <td>
                      <span
                        className={
                          "rounded-full px-2.5 py-1 text-xs " +
                          (p.status === "Active"
                            ? "bg-[#EFF5D0] text-[#526212]"
                            : "bg-surface-muted text-muted-foreground")
                        }
                      >
                        {p.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-2xl border bg-surface p-5">
          <h2 className="mb-4 text-lg font-semibold">Needs Attention</h2>
          {"error" in overview ? (
            <SectionError error={overview.error} />
          ) : overview.data.needs_attention.length ? (
            overview.data.needs_attention.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 border-t py-4"
              >
                <div>
                  <h3 className="text-sm font-medium">{item.title}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {item.workflow}
                  </p>
                </div>
                <span
                  className={
                    "rounded-full px-2.5 py-1 text-xs capitalize " +
                    (severityTone[item.severity.toLowerCase()] ??
                      severityTone.low)
                  }
                >
                  {item.severity}
                </span>
              </div>
            ))
          ) : (
            <p className="py-5 text-sm text-muted-foreground">
              Nothing needs attention right now.
            </p>
          )}
        </section>
        <section className="rounded-2xl border bg-surface p-5">
          <h2 className="mb-4 text-lg font-semibold">Recent Activity</h2>
          {"error" in overview ? (
            <SectionError error={overview.error} />
          ) : overview.data.recent_activity.length ? (
            overview.data.recent_activity.slice(0, 6).map((a, i) => (
              <div key={i} className="flex gap-3 border-t py-4">
                <span className="rounded-full bg-surface-muted p-2">
                  <Bot className="size-4" />
                </span>
                <div>
                  <p className="text-sm font-medium">{a.summary}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {a.agent} &middot; {a.time_str}
                  </p>
                </div>
              </div>
            ))
          ) : (
            <p className="py-5 text-sm text-muted-foreground">
              No agent activity yet.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
