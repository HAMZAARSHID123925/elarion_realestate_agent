"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useOccupancyDemo } from "./demo-provider";
import { demoCompany, demoId, demoProperty } from "@/lib/demo/occupancy";
import {
  activeOn,
  metrics,
  personFields,
  commandSchema,
  type Person,
} from "@/lib/occupancy/contracts";
import {
  Button,
  DemoDialog,
  EmptyState,
  controlClass,
} from "@/components/ui/demo-controls";

const card = "rounded-2xl border bg-surface p-5 shadow-sm";
const masked = (email: string) =>
  email ? email.slice(0, 1) + "•••@" + email.split("@")[1] : "Not provided";
type Dialog =
  | { kind: "person"; person?: Person }
  | { kind: "move-in" }
  | { kind: "owner" }
  | { kind: "move-out"; id: string }
  | { kind: "restore"; id: string }
  | { kind: "archive"; id: string }
  | { kind: "end-owner"; id: string };
type WorkspaceProps = {
  view: "residents" | "owners" | "occupancy";
  id?: string;
  unitId?: string;
};
export function OccupancyWorkspace(props: WorkspaceProps) {
  const m = useOccupancyDemo();
  return (
    <ScopedOccupancyWorkspace key={`${m.propertyId}:${m.role}`} {...props} />
  );
}
function ScopedOccupancyWorkspace({ view, id, unitId }: WorkspaceProps) {
  const m = useOccupancyDemo(),
    [query, setQuery] = useState(""),
    [status, setStatus] = useState("active"),
    [sort, setSort] = useState("name"),
    [page, setPage] = useState(1),
    [dialog, setDialog] = useState<Dialog | null>(null),
    [formError, setFormError] = useState(""),
    [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0, 10));
  useEffect(() => {
    void m.load(); /* Repository is a stable, isolated browser fixture. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const s = m.snapshot,
    person = id ? s?.people.find((p) => p.id === id) : undefined;
  function open(d: Dialog) {
    m.clearFeedback();
    setFormError("");
    setDialog(d);
  }
  const base = () => ({
    companyId: demoCompany,
    propertyId: m.propertyId,
    requestId: crypto.randomUUID(),
    expectedRevision: s?.revision ?? 0,
  });
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dialog || !s || m.pending) return;
    const f = new FormData(e.currentTarget),
      v = (k: string) => String(f.get(k) ?? "");
    let command: unknown;
    if (dialog.kind === "person") {
      const fields = personFields.safeParse({
        name: v("name"),
        email: v("email"),
        phone: v("phone"),
        resident: f.has("resident"),
        owner: f.has("owner"),
      });
      if (!fields.success) {
        setFormError(fields.error.issues[0]?.message ?? "Check the form.");
        return;
      }
      command = {
        ...base(),
        operation: "save-person",
        id: dialog.person?.id ?? crypto.randomUUID(),
        fields: fields.data,
      };
    } else if (dialog.kind === "move-in")
      command = {
        ...base(),
        operation: "move-in",
        id: crypto.randomUUID(),
        unitId: v("unit"),
        personIds: f.getAll("members").map(String),
        primaryPersonId: v("primary"),
        start: v("date"),
      };
    else if (dialog.kind === "owner")
      command = {
        ...base(),
        operation: "assign-owner",
        id: crypto.randomUUID(),
        unitId: v("unit"),
        personId: v("owner"),
        start: v("date"),
      };
    else if (dialog.kind === "move-out")
      command = {
        ...base(),
        operation: "move-out",
        id: dialog.id,
        end: v("date"),
        reason: v("reason"),
      };
    else if (dialog.kind === "end-owner")
      command = {
        ...base(),
        operation: "end-ownership",
        id: dialog.id,
        end: v("date"),
      };
    else if (dialog.kind === "restore")
      command = { ...base(), operation: "restore-person", id: dialog.id };
    else
      command = {
        ...base(),
        operation: "archive-person",
        id: dialog.id,
        reason: v("reason"),
      };
    const parsed = commandSchema.safeParse(command);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Check the form.");
      return;
    }
    if (await m.mutate(parsed.data)) setDialog(null);
  }
  const rows = (s?.people ?? [])
    .filter(
      (p) =>
        (view === "owners" ? p.owner : p.resident) &&
        (status === "all" || p.archived === (status === "archived")) &&
        p.name.toLocaleLowerCase("en").includes(query.toLocaleLowerCase("en")),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : b.name.localeCompare(a.name),
    );
  const unitName = (unitId: string) =>
    s?.units.find((u) => u.id === unitId)?.name ?? "Unavailable unit";
  const name = (personId: string) =>
    s?.people.find((p) => p.id === personId)?.name ?? "Unavailable person";
  const title =
    view === "occupancy"
      ? "Occupancy overview"
      : view === "owners"
        ? "Unit owners"
        : "Residents";
  return (
    <div className="space-y-6 p-5 sm:p-8">
      <div
        role="note"
        className="rounded-xl border border-primary bg-primary/15 p-4 text-sm"
      >
        <strong>PHASE 2 DEMO ONLY</strong> · Synthetic Pakistani property
        fixtures. No Neon connection. All changes reset on refresh. Contacts are
        unverified. Ownership records do not establish legal title.
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-semibold tracking-widest text-muted-foreground">
            PEOPLE & HOMES
          </p>
          <h1 className="text-3xl font-semibold">{title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            People, ownership and household occupancy remain separate records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={m.pending || !s}
            onClick={() => open({ kind: "person" })}
          >
            Add {view === "owners" ? "owner" : "resident"}
          </Button>
          <Button
            disabled={m.pending || !s}
            onClick={() => open({ kind: "move-in" })}
          >
            Register move-in
          </Button>
        </div>
      </div>
      <nav aria-label="People workspace" className="flex flex-wrap gap-2">
        {[
          ["residents", "Residents"],
          ["owners", "Owners"],
          ["occupancy", "Occupancy & history"],
        ].map(([key, label]) => (
          <Link
            key={key}
            href={`/${key}-demo`}
            className={`rounded-full border px-4 py-2 text-sm ${view === key ? "bg-foreground text-white" : "bg-surface"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="text-sm">
          Property context
          <select
            className={controlClass}
            aria-label="Property context"
            value={m.propertyId}
            onChange={(e) => {
              m.changeProperty(e.target.value);
              setPage(1);
            }}
          >
            <option value={demoProperty}>Gulmohar Heights · Karachi</option>
            {m.role === "admin" && (
              <option value={demoId(3)}>Margalla Residences · Islamabad</option>
            )}
          </select>
        </label>
        <label className="text-sm">
          Demo access fixture
          <select
            className={controlClass}
            aria-label="Demo access fixture"
            value={m.role}
            onChange={(e) => m.changeRole(e.target.value)}
          >
            <option value="admin">Company Admin fixture</option>
            <option value="manager">Assigned Property Manager fixture</option>
            <option value="revoked">Revoked access fixture</option>
          </select>
        </label>
        <label className="text-sm">
          As of date
          <input
            className={controlClass}
            type="date"
            value={asOf}
            onChange={(e) => {
              if (e.target.value) {
                setAsOf(e.target.value);
                m.invalidatePortfolio();
              }
            }}
          />
        </label>
      </div>
      {m.pending && <p role="status">Loading demo workspace…</p>}
      {m.error && (
        <div
          role="alert"
          className="rounded-xl border border-danger p-4 text-danger"
        >
          {m.error} <Button onClick={() => void m.load()}>Reload demo</Button>
        </div>
      )}
      {formError && <p role="alert">{formError}</p>}
      {m.notice && (
        <p role="status" className="text-sm text-success">
          {m.notice}
        </p>
      )}
      {s && (
        <>
          {view === "occupancy" && (
            <section className={card}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">
                  Permitted portfolio overview
                </h2>
                <Button onClick={() => void m.loadPortfolio(asOf)}>
                  Calculate permitted portfolio
                </Button>
              </div>
              {m.portfolio ? (
                <p className="mt-3 text-sm">
                  {m.portfolio.units} registered units · {m.portfolio.occupied}{" "}
                  occupied · {m.portfolio.vacant} vacant ·{" "}
                  {m.portfolio.residents} residents · Synthetic authorized scope
                  only
                </p>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">
                  Calculate counts across the properties allowed by the selected
                  demo fixture.
                </p>
              )}
            </section>
          )}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {Object.entries(metrics(s, asOf)).map(([key, value]) => (
              <article key={key} className={card}>
                <p className="text-sm capitalize text-muted-foreground">
                  {key === "units" ? "Registered units" : key}
                </p>
                <p className="mt-3 text-3xl font-semibold">{value}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Synthetic · selected property
                </p>
              </article>
            ))}
          </div>
          {id ? (
            person ? (
              <section className={card}>
                <Link className="text-sm underline" href={`/${view}-demo`}>
                  Back to directory
                </Link>
                <h2 className="mt-4 text-2xl font-semibold">{person.name}</h2>
                <p className="my-3 text-sm">
                  {masked(person.email)} ·{" "}
                  {person.phone ? "••••" + person.phone.slice(-4) : "No phone"}{" "}
                  · Contacts unverified
                </p>
                <p>
                  {person.owner ? "Owner" : ""}
                  {person.owner && person.resident ? " and " : ""}
                  {person.resident ? "Resident" : ""} ·{" "}
                  {person.archived ? "Archived" : "Active"}
                </p>
                <Button
                  disabled={person.archived}
                  onClick={() => open({ kind: "person", person })}
                >
                  Edit person
                </Button>
                <h3 className="mt-6 font-semibold">Relationship history</h3>
                {s.households
                  .filter((h) => h.personIds.includes(person.id))
                  .map((h) => (
                    <p key={h.id} className="mt-2 text-sm">
                      Household · {unitName(h.unitId)} · {h.start} →{" "}
                      {h.end ?? "Open"}
                    </p>
                  ))}
                {s.ownerships
                  .filter((o) => o.personId === person.id)
                  .map((o) => (
                    <p key={o.id} className="mt-2 text-sm">
                      Ownership · {unitName(o.unitId)} · {o.start} →{" "}
                      {o.end ?? "Open"}
                    </p>
                  ))}
              </section>
            ) : (
              <EmptyState title="Person unavailable">
                This person is outside the selected property or does not exist.
              </EmptyState>
            )
          ) : view !== "occupancy" ? (
            <>
              <div className="grid gap-3 sm:grid-cols-[1fr_160px_160px]">
                <label className="text-sm">
                  Search people
                  <input
                    className={controlClass}
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search by name"
                  />
                </label>
                <label className="text-sm">
                  Status
                  <select
                    className={controlClass}
                    aria-label="Status"
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="active">Active</option>
                    <option value="archived">Archived</option>
                    <option value="all">All records</option>
                  </select>
                </label>
                <label className="text-sm">
                  Sort
                  <select
                    className={controlClass}
                    aria-label="Sort"
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                  >
                    <option value="name">Name A–Z</option>
                    <option value="reverse">Name Z–A</option>
                  </select>
                </label>
              </div>
              {rows.length ? (
                <>
                  {view === "residents" && (
                    <div className="hidden overflow-x-auto rounded-2xl border bg-surface lg:block">
                      <table className="data-table">
                        <caption className="sr-only">
                          Synthetic residents in the selected permitted property
                        </caption>
                        <thead>
                          <tr>
                            {[
                              "Resident",
                              "Household unit",
                              "Relationship",
                              "Contact",
                              "Actions",
                            ].map((label) => (
                              <th key={label} scope="col">
                                {label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {rows.slice((page - 1) * 6, page * 6).map((p) => {
                            const household = s.households.find(
                              (h) =>
                                h.personIds.includes(p.id) && activeOn(h, asOf),
                            );
                            return (
                              <tr key={p.id}>
                                <td>
                                  <Link
                                    className="font-semibold hover:underline"
                                    href={`/residents-demo/${p.id}`}
                                  >
                                    {p.name}
                                  </Link>
                                  <p className="mt-1 text-xs text-muted-foreground">
                                    {p.archived ? "Archived" : "Active"} ·
                                    Synthetic
                                  </p>
                                </td>
                                <td>
                                  {household
                                    ? unitName(household.unitId)
                                    : "Not currently assigned"}
                                </td>
                                <td>
                                  {household?.primaryPersonId === p.id
                                    ? "Primary contact"
                                    : "Household member"}
                                  {p.owner && " · Recorded owner"}
                                </td>
                                <td>
                                  <p>{masked(p.email)}</p>
                                  <span className="text-xs text-muted-foreground">
                                    Optional · unverified
                                  </span>
                                </td>
                                <td>
                                  <div className="flex flex-wrap gap-2">
                                    {p.archived ? (
                                      <Button
                                        disabled={m.pending}
                                        onClick={() =>
                                          open({ kind: "restore", id: p.id })
                                        }
                                      >
                                        Restore
                                      </Button>
                                    ) : (
                                      <>
                                        <Button
                                          onClick={() =>
                                            open({ kind: "person", person: p })
                                          }
                                        >
                                          Edit
                                        </Button>
                                        <Button
                                          onClick={() =>
                                            open({ kind: "archive", id: p.id })
                                          }
                                        >
                                          Archive
                                        </Button>
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <div
                    className={`grid gap-4 md:grid-cols-2 xl:grid-cols-3 ${view === "residents" ? "lg:hidden" : ""}`}
                  >
                    {rows.slice((page - 1) * 6, page * 6).map((p) => (
                      <article key={p.id} className={card}>
                        <div className="mb-4 inline-flex rounded-lg bg-primary/30 p-3 text-sm font-semibold">
                          {p.name
                            .split(" ")
                            .slice(1)
                            .map((s) => s[0])
                            .join("")}
                        </div>
                        <Link
                          href={`/${view}-demo/${p.id}`}
                          className="block text-lg font-semibold hover:underline"
                        >
                          {p.name}
                        </Link>
                        <p className="my-2 text-sm text-muted-foreground">
                          {masked(p.email)}
                        </p>
                        <p className="mb-4 text-xs">
                          {p.archived ? "Archived" : "Active"} ·{" "}
                          {p.owner && p.resident
                            ? "Owner & resident"
                            : p.owner
                              ? "Owner"
                              : "Resident"}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {p.archived ? (
                            <Button
                              disabled={m.pending}
                              onClick={() =>
                                open({ kind: "restore", id: p.id })
                              }
                            >
                              Restore
                            </Button>
                          ) : (
                            <>
                              <Button
                                onClick={() =>
                                  open({ kind: "person", person: p })
                                }
                              >
                                Edit
                              </Button>
                              <Button
                                onClick={() =>
                                  open({ kind: "archive", id: p.id })
                                }
                              >
                                Archive
                              </Button>
                            </>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                </>
              ) : (
                <EmptyState title="No matching people">
                  Adjust search and filters, or add a demo person.
                </EmptyState>
              )}
              <div className="flex items-center justify-between">
                <p className="text-sm">
                  {rows.length} records · Page {page}
                </p>
                <div className="flex gap-2">
                  <Button
                    disabled={page === 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    disabled={page * 6 >= rows.length}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <>
              <section className={card}>
                <div className="flex flex-wrap justify-between gap-3">
                  <h2 className="text-xl font-semibold">
                    Unit occupancy details
                  </h2>
                  <Button onClick={() => open({ kind: "owner" })}>
                    Assign recorded owner
                  </Button>
                </div>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {unitId && !s.units.some((u) => u.id === unitId) && (
                    <EmptyState title="Unit unavailable in this property">
                      Choose the permitted property that contains this demo
                      unit, or return to the occupancy overview.
                    </EmptyState>
                  )}
                  {s.units
                    .filter((u) => !unitId || u.id === unitId)
                    .map((u) => {
                      const h = s.households.find(
                        (h) => h.unitId === u.id && activeOn(h, asOf),
                      );
                      return (
                        <article key={u.id} className="rounded-xl border p-4">
                          <Link href={`/occupancy-demo/units/${u.id}`}>
                            <h3 className="text-lg font-semibold hover:underline">
                              Unit {u.name}
                            </h3>
                          </Link>
                          <p className="text-sm text-muted-foreground">
                            {u.building}
                          </p>
                          <p className="my-3 font-medium">
                            {h ? "Occupied" : "Vacant"} as of {asOf}
                          </p>
                          {h && (
                            <>
                              <p className="text-sm">
                                {h.personIds.map(name).join(", ")}
                              </p>
                              <p className="my-2 text-xs">
                                Primary contact: {name(h.primaryPersonId)} ·
                                From {h.start}
                              </p>
                              {!h.end && (
                                <Button
                                  onClick={() =>
                                    open({ kind: "move-out", id: h.id })
                                  }
                                >
                                  Record move-out
                                </Button>
                              )}
                            </>
                          )}
                          <p className="mt-3 text-sm">
                            Recorded owners:{" "}
                            {s.ownerships
                              .filter(
                                (o) => o.unitId === u.id && activeOn(o, asOf),
                              )
                              .map((o) => name(o.personId))
                              .join(", ") || "None recorded"}
                          </p>
                        </article>
                      );
                    })}
                </div>
              </section>
              <section className={card}>
                <h2 className="text-xl font-semibold">Occupancy history</h2>
                {s.households.filter((h) => !unitId || h.unitId === unitId)
                  .length ? (
                  s.households
                    .filter((h) => !unitId || h.unitId === unitId)
                    .map((h) => (
                      <article
                        key={h.id}
                        className="mt-4 flex flex-wrap justify-between gap-3 border-t pt-4"
                      >
                        <div>
                          <p className="font-medium">
                            {unitName(h.unitId)} ·{" "}
                            {h.personIds.map(name).join(", ")}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {h.start} → {h.end ?? "Open occupancy"}
                          </p>
                        </div>
                        {!h.end && (
                          <Button
                            onClick={() => open({ kind: "move-out", id: h.id })}
                          >
                            End household period
                          </Button>
                        )}
                      </article>
                    ))
                ) : (
                  <p className="mt-4 text-sm">No occupancy periods recorded.</p>
                )}
              </section>
              <section className={card}>
                <h2 className="text-xl font-semibold">Ownership history</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Recorded relationships only; share percentages and legal
                  transfer workflows are not implemented.
                </p>
                {s.ownerships
                  .filter((o) => !unitId || o.unitId === unitId)
                  .map((o) => (
                    <article
                      key={o.id}
                      className="mt-4 flex flex-wrap justify-between gap-3 border-t pt-3"
                    >
                      <p>
                        {unitName(o.unitId)} · {name(o.personId)} · {o.start} →{" "}
                        {o.end ?? "Open"}
                      </p>
                      {!o.end && (
                        <Button
                          onClick={() => open({ kind: "end-owner", id: o.id })}
                        >
                          End relationship
                        </Button>
                      )}
                    </article>
                  ))}
              </section>
            </>
          )}
        </>
      )}
      {dialog && s && (
        <DemoDialog
          title={
            dialog.kind === "person"
              ? dialog.person
                ? "Edit demo person"
                : "Add demo person"
              : dialog.kind === "move-in"
                ? "Register demo household"
                : dialog.kind === "owner"
                  ? "Assign demo owner"
                  : dialog.kind === "restore"
                    ? "Restore demo person"
                    : dialog.kind === "archive"
                      ? "Archive demo person"
                      : dialog.kind === "end-owner"
                        ? "End recorded ownership"
                        : "Confirm demo move-out"
          }
          close={() => setDialog(null)}
        >
          <form onSubmit={submit} className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Demo only. Changes are held in memory and reset on refresh.
            </p>
            {dialog.kind === "restore" ? (
              <p className="text-sm">
                Restore this demo person to active status? Historical
                relationships remain unchanged.
              </p>
            ) : dialog.kind === "person" ? (
              <>
                <label className="block text-sm">
                  Full name
                  <input
                    name="name"
                    required
                    maxLength={200}
                    className={controlClass}
                    defaultValue={dialog.person?.name ?? ""}
                  />
                </label>
                <label className="block text-sm">
                  Email (optional, unverified)
                  <input
                    name="email"
                    type="email"
                    className={controlClass}
                    defaultValue={dialog.person?.email ?? ""}
                  />
                </label>
                <label className="block text-sm">
                  Phone (optional, unverified)
                  <input
                    name="phone"
                    maxLength={40}
                    className={controlClass}
                    defaultValue={dialog.person?.phone ?? ""}
                  />
                </label>
                <div className="flex gap-5">
                  <label>
                    <input
                      type="checkbox"
                      name="resident"
                      defaultChecked={
                        dialog.person?.resident ?? view !== "owners"
                      }
                    />{" "}
                    Resident
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      name="owner"
                      defaultChecked={dialog.person?.owner ?? view === "owners"}
                    />{" "}
                    Owner
                  </label>
                </div>
              </>
            ) : (
              <>
                {(dialog.kind === "move-in" || dialog.kind === "owner") && (
                  <label className="block text-sm">
                    Unit
                    <select
                      aria-label="Unit"
                      name="unit"
                      required
                      className={controlClass}
                    >
                      <option value="">Select unit</option>
                      {s?.units
                        .filter((u) => u.active)
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                {dialog.kind === "move-in" && (
                  <>
                    <fieldset className="space-y-2 rounded-lg border p-3">
                      <legend className="text-sm">Household members</legend>
                      {s?.people
                        .filter((p) => p.resident && !p.archived)
                        .map((p) => (
                          <label key={p.id} className="block text-sm">
                            <input
                              type="checkbox"
                              name="members"
                              value={p.id}
                            />{" "}
                            {p.name}
                          </label>
                        ))}
                    </fieldset>
                    <label className="block text-sm">
                      Primary contact
                      <select
                        aria-label="Primary contact"
                        name="primary"
                        required
                        className={controlClass}
                      >
                        <option value="">Choose a household member</option>
                        {s?.people
                          .filter((p) => p.resident && !p.archived)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <p className="text-xs">
                      One household per unit. Family members share one period;
                      primary contact must be selected above.
                    </p>
                  </>
                )}
                {dialog.kind === "owner" && (
                  <label className="block text-sm">
                    Recorded owner
                    <select
                      aria-label="Recorded owner"
                      name="owner"
                      required
                      className={controlClass}
                    >
                      <option value="">Select owner</option>
                      {s?.people
                        .filter((p) => p.owner && !p.archived)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                {dialog.kind !== "archive" && (
                  <label className="block text-sm">
                    {dialog.kind === "move-out" || dialog.kind === "end-owner"
                      ? "End date (first day no longer occupying/owning)"
                      : "Start date"}
                    <input
                      name="date"
                      type="date"
                      required
                      defaultValue={asOf}
                      className={controlClass}
                    />
                  </label>
                )}
                {(dialog.kind === "move-out" || dialog.kind === "archive") && (
                  <label className="block text-sm">
                    Reason
                    <textarea
                      name="reason"
                      required
                      maxLength={500}
                      className={controlClass}
                    />
                  </label>
                )}
                {dialog.kind === "move-out" && (
                  <p className="text-sm">
                    This ends the complete household period and preserves all
                    history. No deposit, handover or financial clearance is
                    implied.
                  </p>
                )}
              </>
            )}
            {formError && (
              <p role="alert" className="text-sm text-danger">
                {formError}
              </p>
            )}
            {m.error && (
              <p role="alert" className="text-sm text-danger">
                {m.error}
              </p>
            )}
            <Button type="submit" disabled={m.pending}>
              {m.pending ? "Saving…" : "Confirm demo change"}
            </Button>
          </form>
        </DemoDialog>
      )}
    </div>
  );
}
