"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import {
  Building2,
  DoorOpen,
  Layers3,
  ArrowUpRight,
  Plus,
  Search,
  ArrowRight,
  CircleAlert,
} from "lucide-react";
import { useDemoBuildings } from "@/components/buildings/demo-provider";
import { EntityForm } from "@/components/buildings/buildings-workspace";
import {
  Button,
  DemoDialog,
  EmptyState,
  actionClass,
  controlClass,
} from "@/components/ui/demo-controls";
import type { Draft } from "@/lib/demo/buildings";

export function WorkspaceHeading({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="mb-2 text-[11px] font-semibold tracking-[.12em] text-muted-foreground uppercase">
          UnitRally / Demo workspace
        </p>
        <h1 className="text-3xl font-semibold">{title}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          {description}
        </p>
      </div>
      {action}
    </header>
  );
}
export function Metric({
  title,
  value,
  note,
  icon,
}: {
  title: string;
  value: number | string;
  note: string;
  icon: ReactNode;
}) {
  return (
    <article className="rounded-2xl border bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
          {title}
        </h2>
        <span className="rounded-lg bg-[#EDF1DF] p-2 text-[#526212]">
          {icon}
        </span>
      </div>
      <p className="mt-4 text-3xl font-semibold tracking-tight tabular-nums">
        {value}
      </p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">{note}</p>
    </article>
  );
}
export function PortfolioOverview() {
  const { data, activity } = useDemoBuildings();
  const [query, setQuery] = useState("");
  const incomplete = data.buildings.filter(
    (b) => !data.floors.some((f) => f.buildingId === b.id),
  );
  return (
    <div className="space-y-6">
      <WorkspaceHeading
        title="Good morning, Admin"
        description="Here's what's happening across your properties. These are synthetic demo records, not connected company data."
        action={
          <Link className={actionClass} href="/buildings/new">
            <Plus className="size-4" />
            Add Building
          </Link>
        }
      />
      <section
        aria-label="Synthetic portfolio counts"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <Metric
          title="Total Buildings"
          value={data.buildings.length}
          note="Across this demo workspace"
          icon={<Building2 className="size-4" />}
        />
        <Metric
          title="Total Units"
          value={data.units.length}
          note="Registered demo units"
          icon={<DoorOpen className="size-4" />}
        />
        <Metric
          title="Configured Floors"
          value={data.floors.length}
          note="With or without a real block"
          icon={<Layers3 className="size-4" />}
        />
        <Metric
          title="Buildings Needing Setup"
          value={incomplete.length}
          note="No floors configured yet"
          icon={<CircleAlert className="size-4" />}
        />
      </section>
      <section className="overflow-hidden rounded-2xl border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <h2 className="text-lg font-semibold">
              Your Buildings{" "}
              <span className="ml-2 rounded-md bg-surface-muted px-2 py-1 text-xs font-medium">
                {data.buildings.length} total
              </span>
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              A clear view of your building structure.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="relative">
              <span className="sr-only">Search portfolio</span>
              <Search
                aria-hidden="true"
                className="absolute top-3.5 left-3 size-4 text-muted-foreground"
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className={controlClass + " pl-9"}
                placeholder="Filter portfolioâ€¦"
              />
            </label>
            <Link
              href="/buildings"
              className="text-sm font-semibold text-primary"
            >
              View All <ArrowRight className="ml-1 inline size-4" />
            </Link>
          </div>
        </div>
        <div className="hidden overflow-x-auto md:block">
          <table className="data-table">
            <caption className="sr-only">
              Synthetic buildings in this demo
            </caption>
            <thead>
              <tr>
                <th>Building name</th>
                <th>Location</th>
                <th>Floors</th>
                <th>Units</th>
                <th>Setup status</th>
                <th>
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.buildings
                .filter((b) =>
                  (b.name + " " + b.location)
                    .toLowerCase()
                    .includes(query.toLowerCase()),
                )
                .map((b) => {
                  const floors = data.floors.filter(
                    (f) => f.buildingId === b.id,
                  ).length;
                  return (
                    <tr key={b.id}>
                      <td>
                        <Link
                          className="flex items-center gap-3 font-medium hover:underline"
                          href={"/buildings/" + b.id}
                        >
                          <span className="flex size-9 items-center justify-center rounded-lg bg-[#EDF1DF] text-xs font-semibold">
                            {b.name
                              .split(" ")
                              .map((n) => n[0])
                              .slice(0, 2)
                              .join("")}
                          </span>
                          {b.name}
                        </Link>
                      </td>
                      <td className="max-w-56 text-muted-foreground">
                        {b.location.replace(" Â· Synthetic location", "")}
                      </td>
                      <td>{floors}</td>
                      <td>
                        {data.units.filter((u) => u.buildingId === b.id).length}
                      </td>
                      <td>
                        <span
                          className={
                            "rounded-full px-2.5 py-1 text-xs " +
                            (floors
                              ? "bg-[#EFF5D0] text-[#526212]"
                              : "bg-amber-50 text-amber-800")
                          }
                        >
                          {floors ? "Configured" : "Needs floors"}
                        </span>
                      </td>
                      <td>
                        <Link
                          aria-label={"Open " + b.name}
                          href={"/buildings/" + b.id}
                        >
                          <ArrowUpRight className="size-4" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
        <div className="divide-y md:hidden">
          {data.buildings
            .filter((b) =>
              (b.name + " " + b.location)
                .toLowerCase()
                .includes(query.toLowerCase()),
            )
            .map((b) => (
              <Link
                href={"/buildings/" + b.id}
                key={b.id}
                className="block p-5"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold">{b.name}</h3>
                  <ArrowRight className="size-4" />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {b.location}
                </p>
                <p className="mt-3 text-sm">
                  {data.floors.filter((f) => f.buildingId === b.id).length}{" "}
                  floors Â·{" "}
                  {data.units.filter((u) => u.buildingId === b.id).length} units
                </p>
              </Link>
            ))}
        </div>
        {!data.buildings.some((b) =>
          (b.name + " " + b.location)
            .toLowerCase()
            .includes(query.toLowerCase()),
        ) && (
          <EmptyState title="No matching buildings">
            Try a different name or location.
          </EmptyState>
        )}
      </section>
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-2xl border bg-surface p-5">
          <h2 className="mb-4 text-lg font-semibold">Needs Attention</h2>
          {incomplete.map((b) => (
            <Link
              href={"/buildings/" + b.id + "/floors"}
              key={b.id}
              className="flex items-center justify-between gap-4 border-t py-4"
            >
              <div>
                <h3 className="text-sm font-medium">Configure floors</h3>
                <p className="mt-1 text-xs text-muted-foreground">{b.name}</p>
              </div>
              <ArrowRight className="size-4" />
            </Link>
          ))}
          {!incomplete.length && (
            <p className="py-5 text-sm text-muted-foreground">
              Every demo building has a floor configured.
            </p>
          )}
          <Link
            className="mt-4 block text-sm font-medium text-primary"
            href="/staff-demo"
          >
            Review staff assignments â†’
          </Link>
        </section>
        <section className="rounded-2xl border bg-surface p-5">
          <div className="flex justify-between">
            <h2 className="text-lg font-semibold">Recent Activity</h2>
            <Link className="text-sm text-primary" href="/activity">
              View All
            </Link>
          </div>
          {activity.slice(0, 4).map((a) => (
            <div key={a.id} className="mt-4 flex gap-3 border-t pt-4">
              <span className="rounded-full bg-surface-muted p-2">
                <Building2 className="size-4" />
              </span>
              <div>
                <p className="text-sm font-medium">
                  {a.label}: {a.record}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Demo-only change Â· {new Date(a.at).toLocaleTimeString()}
                </p>
              </div>
            </div>
          ))}
          {!activity.length && (
            <p className="py-8 text-sm leading-6 text-muted-foreground">
              No changes this session. Add or edit a demo building to see
              operational activity here. Privileged audit records are not
              exposed.
            </p>
          )}
        </section>
      </div>
      <section className="flex flex-wrap items-center gap-3 rounded-2xl border bg-surface p-5">
        <h2 className="mr-auto text-sm font-semibold">Quick Actions</h2>
        {(
          [
            ["Add Building", "/buildings/new"],
            ["Add Unit", "/units"],
            ["Invite Staff", "/staff-demo"],
            ["Manage Assignments", "/staff-demo"],
          ] as const
        ).map(([label, href]) => (
          <Link
            className="flex min-h-11 items-center gap-2 rounded-lg border px-4 text-sm font-medium hover:bg-surface-muted"
            href={href}
            key={label}
          >
            <Plus className="size-4" />
            {label}
          </Link>
        ))}
      </section>
      <p className="text-xs text-muted-foreground">
        Building data is not connected. Refresh resets demo records.{" "}
        <Link href="/building-integration-demo" className="underline">
          Explore the separate archive/restore contract fixture
        </Link>
        .
      </p>
    </div>
  );
}
export function UnitsDirectory() {
  const { data, repository, refresh } = useDemoBuildings();
  const [building, setBuilding] = useState(""),
    [floor, setFloor] = useState(""),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(1),
    [sort, setSort] = useState("asc");
  const [selected, setSelected] = useState<string | null>(null),
    [editing, setEditing] = useState(false),
    [adding, setAdding] = useState(false),
    [notice, setNotice] = useState("");
  const units = data.units
    .filter(
      (u) =>
        (!building || u.buildingId === building) &&
        (!floor || u.floorId === floor) &&
        u.name.toLowerCase().includes(query.toLowerCase()),
    )
    .sort(
      (a, b) =>
        (sort === "asc" ? 1 : -1) *
        a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
  const item = data.units.find((u) => u.id === selected),
    scope = building || item?.buildingId || "";
  const floors = data.floors.filter((f) => f.buildingId === scope),
    blocks = data.blocks.filter((b) => b.buildingId === scope);
  const save = (draft: Draft) => {
    repository.save("unit", scope, draft, adding ? undefined : item?.id);
    refresh();
    setSelected(null);
    setAdding(false);
    setEditing(false);
    setNotice("Demo-only unit saved. Refresh resets changes.");
  };
  return (
    <div className="space-y-6">
      <WorkspaceHeading
        title="Units"
        description="Every unit has a floor. Unit numbers are unique across the entire building, including other blocks."
        action={
          <Button
            disabled={!building || !floors.length}
            onClick={() => setAdding(true)}
          >
            <Plus className="size-4" />
            Add demo unit
          </Button>
        }
      />
      <div className="grid gap-4 rounded-2xl border bg-surface p-5 sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-sm">
          Building
          <select
            className={controlClass}
            value={building}
            onChange={(e) => {
              setBuilding(e.target.value);
              setFloor("");
              setPage(1);
            }}
          >
            <option value="">All demo buildings</option>
            {data.buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Floor
          <select
            className={controlClass}
            value={floor}
            onChange={(e) => {
              setFloor(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All floors</option>
            {data.floors
              .filter((f) => !building || f.buildingId === building)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} Â·{" "}
                  {data.buildings.find((b) => b.id === f.buildingId)?.name}
                </option>
              ))}
          </select>
        </label>
        <label className="text-sm">
          Search units
          <input
            className={controlClass}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Unit number"
          />
        </label>
        <label className="text-sm">
          Sort
          <select
            className={controlClass}
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="asc">Unit number Aâ€“Z</option>
            <option value="desc">Unit number Zâ€“A</option>
          </select>
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        Synthetic demo Â· Select a building with a floor to add a unit.{" "}
        <Link href="/building-integration-demo?kind=unit" className="underline">
          Archive/restore contract fixture
        </Link>
      </p>
      {notice && (
        <p role="status" className="rounded-lg border bg-surface p-4 text-sm">
          {notice}
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {units.slice((page - 1) * 12, page * 12).map((u) => (
          <button
            key={u.id}
            onClick={() => {
              setSelected(u.id);
              setEditing(false);
            }}
            className="rounded-2xl border bg-surface p-5 text-left transition-shadow hover:shadow-sm"
          >
            <span className="mb-4 flex size-9 items-center justify-center rounded-lg bg-[#EDF1DF]">
              <DoorOpen className="size-4" />
            </span>
            <h2 className="text-lg font-semibold">{u.name}</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {data.buildings.find((b) => b.id === u.buildingId)?.name}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Floor {data.floors.find((f) => f.id === u.floorId)?.name}
            </p>
            <span className="mt-4 block text-xs font-medium text-primary">
              View unit â†’
            </span>
          </button>
        ))}
      </div>
      {!units.length && (
        <EmptyState title="No matching units">
          Clear filters or select a building to register a unit.
        </EmptyState>
      )}
      <div className="flex items-center justify-between gap-4 text-sm">
        <span>
          {units.length} demo units Â· Page {page}
        </span>
        <div className="flex gap-2">
          <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <Button
            disabled={page * 12 >= units.length}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      </div>
      {(item || adding) && (
        <DemoDialog
          title={
            adding
              ? "Add demo unit"
              : editing
                ? "Edit demo unit"
                : "Unit details"
          }
          close={() => {
            setSelected(null);
            setAdding(false);
          }}
        >
          {editing || adding ? (
            <EntityForm
              kind="unit"
              initial={{
                name: item && !adding ? item.name : "",
                floorId: item && !adding ? item.floorId : (floors[0]?.id ?? ""),
                blockId: "",
                location: "",
              }}
              floors={floors}
              blocks={blocks}
              save={save}
              cancel={() => {
                setAdding(false);
                setSelected(null);
              }}
            />
          ) : (
            <>
              <h2 className="text-2xl font-semibold">{item?.name}</h2>
              <dl className="my-5 space-y-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">Building</dt>
                  <dd>
                    {
                      data.buildings.find((b) => b.id === item?.buildingId)
                        ?.name
                    }
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Mandatory floor</dt>
                  <dd>
                    {data.floors.find((f) => f.id === item?.floorId)?.name}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Block</dt>
                  <dd>
                    {data.blocks.find(
                      (b) =>
                        b.id ===
                        data.floors.find((f) => f.id === item?.floorId)
                          ?.blockId,
                    )?.name ?? "No block"}
                  </dd>
                </div>
              </dl>
              <Button onClick={() => setEditing(true)}>Edit demo unit</Button>
              <aside className="mt-4 rounded-lg border border-dashed p-3 text-sm">
                <p>
                  Occupancy for this Phase 1 fixture is not connected. No
                  resident records are inferred from its unit number.
                </p>
                <Link
                  className="mt-2 inline-block underline"
                  href="/occupancy-demo"
                >
                  Open separate Phase 2 occupancy demo
                </Link>
              </aside>
            </>
          )}
        </DemoDialog>
      )}
    </div>
  );
}
export function FloorDetail({ id }: { id: string }) {
  const { data } = useDemoBuildings();
  const floor = data.floors.find((f) => f.id === id),
    building = data.buildings.find((b) => b.id === floor?.buildingId);
  if (!floor || !building)
    return (
      <EmptyState title="Floor unavailable">
        The demo record may have reset.{" "}
        <Link href="/buildings" className="underline">
          Open Buildings
        </Link>
        .
      </EmptyState>
    );
  return (
    <div>
      <WorkspaceHeading
        title={"Floor " + floor.name}
        description={
          building.name +
          " Â· " +
          (data.blocks.find((b) => b.id === floor.blockId)?.name ?? "No block")
        }
        action={
          <Link
            className={actionClass}
            href={`/buildings/${building.id}/units`}
          >
            Manage units
          </Link>
        }
      />
      <Link
        className="text-sm text-primary underline"
        href={`/buildings/${building.id}/floors`}
      >
        Back to building floors
      </Link>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data.units
          .filter((u) => u.floorId === id)
          .map((u) => (
            <Link
              key={u.id}
              href="/units"
              className="rounded-2xl border bg-surface p-6"
            >
              <DoorOpen className="mb-6 size-5 text-primary" />
              <h2 className="text-xl font-semibold">{u.name}</h2>
              <p className="mt-2 text-xs text-muted-foreground">
                Registered demo unit
              </p>
            </Link>
          ))}
      </div>
      {!data.units.some((u) => u.floorId === id) && (
        <div className="mt-6">
          <EmptyState title="No units on this floor">
            Use Manage units to register the first demo unit.
          </EmptyState>
        </div>
      )}
    </div>
  );
}
