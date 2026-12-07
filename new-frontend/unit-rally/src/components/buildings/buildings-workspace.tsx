"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Building2, MapPin, ArrowRight, Layers3 } from "lucide-react";
import { useDemoBuildings } from "./demo-provider";
import {
  Button,
  DemoDialog,
  EmptyState,
  actionClass,
  controlClass,
} from "@/components/ui/demo-controls";
import type { Draft, EntityKind } from "@/lib/demo/buildings";
import {
  buildingForm,
  blockForm,
  floorForm,
  unitForm,
} from "@/lib/demo/buildings";

const blank: Draft = { name: "", location: "", blockId: "", floorId: "" };
type Editor = { kind: EntityKind; id?: string; initial: Draft };

export function BuildingsWorkspace({ segments }: { segments: string[] }) {
  const { data, repository, refresh } = useDemoBuildings();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [notice, setNotice] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [reset, setReset] = useState(false);
  const building = data.buildings.find((row) => row.id === segments[0]);
  const isNew = segments[0] === "new";
  const isEdit = segments[1] === "edit";
  const tab = segments[1] ?? "overview";
  const blocks = data.blocks.filter((row) => row.buildingId === building?.id);
  const floors = data.floors.filter((row) => row.buildingId === building?.id);
  const units = data.units.filter((row) => row.buildingId === building?.id);
  // Free-text search includes empty queries and Unicode addresses; it is not an
  // authoritative identifier key or a uniqueness/validation boundary.
  const searchText = (value: string) =>
    value.trim().normalize("NFC").toLowerCase();
  const visible = (value: string) =>
    searchText(value).includes(searchText(search));
  const path = `/buildings/${building?.id}`;

  function save(kind: EntityKind, draft: Draft, id?: string) {
    const saved = repository.save(kind, building?.id ?? "", draft, id);
    refresh();
    setEditor(null);
    setNotice(
      "Demo-only changes saved in memory. Refresh resets all demo records.",
    );
    if (kind === "building") router.push(`/buildings/${saved}`);
  }
  function open(kind: EntityKind, id?: string) {
    const row =
      kind === "block"
        ? blocks.find((r) => r.id === id)
        : kind === "floor"
          ? floors.find((r) => r.id === id)
          : units.find((r) => r.id === id);
    setEditor({
      kind,
      ...(id ? { id } : {}),
      initial: { ...blank, floorId: floors[0]?.id ?? "", ...(row ?? {}) },
    });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="rounded-lg border border-primary/20 bg-surface-muted px-5 py-4 text-sm leading-6">
        <strong>Demo only · Synthetic Pakistani buildings.</strong> No customer
        records, authentication or database connection. Changes stay in this
        browser session’s memory and reset on refresh.{" "}
        <button
          onClick={() => setReset(true)}
          className="font-semibold text-primary underline underline-offset-4"
        >
          Reset demo data
        </button>
      </div>
      <nav
        aria-label="Building breadcrumbs"
        className="flex flex-wrap gap-2 text-sm text-muted-foreground"
      >
        <Link href="/dashboard" className="underline">
          Dashboard
        </Link>
        <span>/</span>
        <Link href="/buildings" className="underline">
          Buildings
        </Link>
        {building && (
          <>
            <span>/</span>
            <Link className="underline" href={path}>
              {building.name}
            </Link>
          </>
        )}
      </nav>
      <div role="status" aria-live="polite" className="text-sm text-primary">
        {notice}
      </div>

      {isNew || (building && isEdit) ? (
        <>
          <header>
            <p className="text-xs font-semibold tracking-widest text-primary uppercase">
              Demo building setup
            </p>
            <h1 className="mt-2 text-3xl font-semibold">
              {isNew ? "Add building" : "Edit building"}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Prototype fields only. Address requirements and operational
              catalogs remain pending.
            </p>
          </header>
          <section className="max-w-2xl rounded-lg border bg-surface p-6">
            <EntityForm
              kind="building"
              initial={
                building
                  ? {
                      ...blank,
                      name: building.name,
                      location: building.location,
                    }
                  : blank
              }
              floors={[]}
              blocks={[]}
              save={(draft) => save("building", draft, building?.id)}
              cancel={() => router.push(building ? path : "/buildings")}
            />
          </section>
        </>
      ) : segments.length &&
        (!building ||
          segments.length > 2 ||
          !["overview", "blocks", "floors", "units"].includes(tab)) ? (
        <EmptyState title="Demo page not found">
          The record may have reset on refresh.{" "}
          <Link href="/buildings" className="text-primary underline">
            Return to demo buildings
          </Link>
          .
        </EmptyState>
      ) : !building ? (
        <>
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold tracking-widest text-primary uppercase">
                Portfolio / Demo workspace
              </p>
              <h1 className="mt-2 text-3xl font-semibold">Buildings</h1>
              <p className="mt-2 text-muted-foreground">
                Explore the spaces you manage, one floor at a time.
              </p>
            </div>
            <Link className={actionClass} href="/buildings/new">
              Add demo building
            </Link>
          </header>
          <div className="grid gap-4 rounded-lg border bg-surface p-4 sm:grid-cols-2">
            <label className="space-y-2 text-sm font-medium">
              Search buildings
              <input
                className={controlClass}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name or location"
              />
            </label>
            <label className="space-y-2 text-sm font-medium">
              Layout filter
              <select
                className={controlClass}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">All layouts</option>
                <option value="blocks">With real blocks</option>
                <option value="blockless">Without blocks</option>
              </select>
            </label>
          </div>
          <p className="text-sm text-muted-foreground">
            Synthetic examples · Karachi, Islamabad and Lahore
          </p>
          <div className="hidden overflow-hidden rounded-2xl border bg-surface md:block">
            <table className="data-table">
              <caption>
                Synthetic building directory · Changes reset on refresh
              </caption>
              <thead>
                <tr>
                  <th>Building name</th>
                  <th>Location</th>
                  <th>Blocks</th>
                  <th>Floors</th>
                  <th>Units</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.buildings
                  .filter(
                    (row) =>
                      visible(`${row.name} ${row.location}`) &&
                      (!filter ||
                        data.blocks.some((b) => b.buildingId === row.id) ===
                          (filter === "blocks")),
                  )
                  .map((row) => (
                    <tr key={row.id}>
                      <td>
                        <h2 className="font-semibold">
                          <Link
                            href={`/buildings/${row.id}`}
                            className="flex items-center gap-3 hover:underline"
                          >
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#EDF1DF] text-xs">
                              {row.name
                                .split(" ")
                                .map((n) => n[0])
                                .slice(0, 2)
                                .join("")}
                            </span>
                            {row.name}
                          </Link>
                        </h2>
                      </td>
                      <td className="max-w-64 text-muted-foreground">
                        {row.location.replace(" · Synthetic location", "") ||
                          "Not supplied"}
                      </td>
                      <td>
                        {data.blocks.filter((b) => b.buildingId === row.id)
                          .length || "No block"}
                      </td>
                      <td>
                        {
                          data.floors.filter((f) => f.buildingId === row.id)
                            .length
                        }
                      </td>
                      <td>
                        {
                          data.units.filter((u) => u.buildingId === row.id)
                            .length
                        }
                      </td>
                      <td>
                        <Link
                          href={`/buildings/${row.id}`}
                          className="text-primary underline underline-offset-4"
                        >
                          Open building
                        </Link>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-4 md:hidden">
            {data.buildings
              .filter(
                (row) =>
                  visible(`${row.name} ${row.location}`) &&
                  (!filter ||
                    data.blocks.some((b) => b.buildingId === row.id) ===
                      (filter === "blocks")),
              )
              .map((row) => (
                <article
                  key={row.id}
                  className="flex flex-col rounded-lg border bg-surface p-6"
                >
                  <div className="mb-6 flex items-center justify-between">
                    <Building2
                      className="size-8 text-primary"
                      aria-hidden="true"
                    />
                    <span className="rounded-full bg-surface-muted px-3 py-1 text-xs font-medium">
                      Synthetic
                    </span>
                  </div>
                  <h2 className="text-xl font-semibold">
                    <Link
                      href={`/buildings/${row.id}`}
                      className="hover:underline"
                    >
                      {row.name}
                    </Link>
                  </h2>
                  <p className="mt-3 flex gap-2 text-sm leading-6 text-muted-foreground">
                    <MapPin
                      className="mt-1 size-4 shrink-0"
                      aria-hidden="true"
                    />
                    {row.location || "No demo location entered"}
                  </p>
                  <div className="mt-6 flex gap-5 border-t pt-4 text-sm">
                    <span>
                      {
                        data.floors.filter((f) => f.buildingId === row.id)
                          .length
                      }{" "}
                      demo floors
                    </span>
                    <span>
                      {data.units.filter((u) => u.buildingId === row.id).length}{" "}
                      demo units
                    </span>
                  </div>
                  <Link
                    href={`/buildings/${row.id}`}
                    className="mt-5 flex min-h-11 items-center justify-between font-semibold text-primary"
                  >
                    Open building
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </article>
              ))}
          </div>
          {!data.buildings.some(
            (row) =>
              visible(`${row.name} ${row.location}`) &&
              (!filter ||
                data.blocks.some((b) => b.buildingId === row.id) ===
                  (filter === "blocks")),
          ) && (
            <EmptyState title="No matching demo buildings">
              Try another search or clear the layout filter.{" "}
              <button
                className="text-primary underline"
                onClick={() => {
                  setSearch("");
                  setFilter("");
                }}
              >
                Clear filters
              </button>
            </EmptyState>
          )}
        </>
      ) : (
        <>
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold tracking-widest text-primary uppercase">
                Synthetic building
              </p>
              <h1 className="mt-2 text-3xl font-semibold">{building.name}</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {building.location || "No demo location entered"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                className="inline-flex min-h-11 items-center rounded-lg border bg-surface px-4 text-sm"
                href="/building-integration-demo"
              >
                Archive / restore fixture
              </Link>
              <Link className={actionClass} href={`${path}/edit`}>
                Edit demo building
              </Link>
            </div>
          </header>
          <nav
            aria-label="Building sections"
            className="flex flex-wrap gap-2 border-b pb-3"
          >
            {["overview", "blocks", "floors", "units"].map((section) => (
              <Link
                key={section}
                aria-current={tab === section ? "page" : undefined}
                className={`min-h-11 rounded-md px-4 py-3 text-sm font-medium capitalize ${tab === section ? "bg-primary text-primary-foreground" : "bg-surface"}`}
                href={section === "overview" ? path : `${path}/${section}`}
              >
                {section[0]?.toUpperCase()}
                {section.slice(1)}
              </Link>
            ))}
          </nav>
          {tab === "overview" ? (
            <div className="grid gap-4 md:grid-cols-3">
              {[
                {
                  title: "Blocks",
                  count: blocks.length,
                  description: "Optional real blocks. No artificial defaults.",
                },
                {
                  title: "Floors",
                  count: floors.length,
                  description:
                    "Every unit needs a floor, with or without a block.",
                },
                {
                  title: "Units",
                  count: units.length,
                  description:
                    "Unit numbers are unique across this demo building.",
                },
              ].map((item) => (
                <Link
                  key={item.title}
                  href={`${path}/${item.title.toLowerCase()}`}
                  className="rounded-lg border bg-surface p-6 hover:border-primary"
                >
                  <Layers3 className="size-5 text-primary" aria-hidden="true" />
                  <h2 className="mt-4 text-lg font-semibold">{item.title}</h2>
                  <p className="mt-2 text-3xl font-semibold">
                    {item.count}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      demo records
                    </span>
                  </p>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">
                    {item.description}
                  </p>
                </Link>
              ))}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-xl font-semibold capitalize">{tab}</h2>
                <Button
                  onClick={() =>
                    open(
                      tab === "blocks"
                        ? "block"
                        : tab === "floors"
                          ? "floor"
                          : "unit",
                    )
                  }
                  disabled={tab === "units" && !floors.length}
                >
                  Add demo{" "}
                  {tab === "blocks"
                    ? "block"
                    : tab === "floors"
                      ? "floor"
                      : "unit"}
                </Button>
              </div>
              {tab === "units" && !floors.length && (
                <p className="text-sm text-warning">
                  Create a floor before adding a unit.{" "}
                  <Link href={`${path}/floors`} className="underline">
                    Open floors
                  </Link>
                  .
                </p>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-2 text-sm font-medium">
                  Search {tab}
                  <input
                    className={controlClass}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                {tab !== "blocks" && (
                  <label className="space-y-2 text-sm font-medium">
                    {tab === "units" ? "Floor filter" : "Block filter"}
                    <select
                      className={controlClass}
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      <option value="">
                        All {tab === "units" ? "floors" : "blocks / no block"}
                      </option>
                      {tab === "floors" && (
                        <option value="none">No block</option>
                      )}
                      {(tab === "units" ? floors : blocks).map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                          {"blockId" in r
                            ? ` · ${blocks.find((b) => b.id === r.blockId)?.name ?? "No block"}`
                            : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <div className="space-y-3">
                {(tab === "blocks" ? blocks : tab === "floors" ? floors : units)
                  .filter(
                    (row) =>
                      visible(row.name) &&
                      (!filter ||
                        ("floorId" in row
                          ? row.floorId === filter
                          : "blockId" in row
                            ? (row.blockId || "none") === filter
                            : true)),
                  )
                  .map((row) => (
                    <article
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-surface p-5"
                    >
                      <div className="min-w-0">
                        <h3 className="font-semibold break-words">
                          {"blockId" in row ? (
                            <Link
                              href={`/floors/${row.id}`}
                              className="hover:underline"
                            >
                              {row.name}
                            </Link>
                          ) : (
                            row.name
                          )}
                        </h3>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {"floorId" in row
                            ? `Floor ${floors.find((f) => f.id === row.floorId)?.name} · ${blocks.find((b) => b.id === floors.find((f) => f.id === row.floorId)?.blockId)?.name ?? "No block"}`
                            : "blockId" in row
                              ? (blocks.find((b) => b.id === row.blockId)
                                  ?.name ?? "No block · directly in building")
                              : "Real block · synthetic example"}
                        </p>
                      </div>
                      <button
                        className="min-h-11 rounded-md border px-4 text-sm font-medium text-primary"
                        onClick={() =>
                          open(
                            tab === "blocks"
                              ? "block"
                              : tab === "floors"
                                ? "floor"
                                : "unit",
                            row.id,
                          )
                        }
                      >
                        Edit demo{" "}
                        {tab === "blocks"
                          ? "block"
                          : tab === "floors"
                            ? "floor"
                            : "unit"}
                        <span className="sr-only"> {row.name}</span>
                      </button>
                    </article>
                  ))}
              </div>
              {!(
                tab === "blocks" ? blocks : tab === "floors" ? floors : units
              ).some(
                (row) =>
                  visible(row.name) &&
                  (!filter ||
                    ("floorId" in row
                      ? row.floorId === filter
                      : "blockId" in row
                        ? (row.blockId || "none") === filter
                        : true)),
              ) && (
                <EmptyState
                  title={
                    search || filter
                      ? "No matching demo records"
                      : `No demo ${tab} yet`
                  }
                >
                  {search || filter
                    ? "Clear filters or try another label."
                    : tab === "blocks"
                      ? "Blocks are optional. Add one only when the building has a real block."
                      : "Use the demo add action to explore this workflow."}
                </EmptyState>
              )}
            </>
          )}
        </>
      )}
      {editor && (
        <DemoDialog
          title={`${editor.id ? "Edit" : "Add"} demo ${editor.kind}`}
          close={() => setEditor(null)}
        >
          <EntityForm
            kind={editor.kind}
            initial={editor.initial}
            blocks={blocks}
            floors={floors}
            save={(draft) => save(editor.kind, draft, editor.id)}
            cancel={() => setEditor(null)}
          />
        </DemoDialog>
      )}
      {reset && (
        <DemoDialog title="Reset demo data?" close={() => setReset(false)}>
          <p className="mb-6 text-sm leading-6">
            This discards all in-memory demo edits and restores synthetic
            examples. No database or customer records are affected.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              onClick={() => {
                repository.reset();
                refresh();
                setReset(false);
                setNotice(
                  "Synthetic examples restored. Demo-only changes discarded.",
                );
                router.push("/buildings");
              }}
            >
              Confirm demo reset
            </Button>
            <button className="min-h-11 px-4" onClick={() => setReset(false)}>
              Cancel
            </button>
          </div>
        </DemoDialog>
      )}
    </div>
  );
}

export function EntityForm({
  kind,
  initial,
  floors,
  blocks,
  save,
  cancel,
}: {
  kind: EntityKind;
  initial: Draft;
  floors: { id: string; name: string; blockId: string }[];
  blocks: { id: string; name: string }[];
  save: (draft: Draft) => void;
  cancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [review, setReview] = useState(false);
  const [saving, setSaving] = useState(false);
  function submit(event: FormEvent) {
    event.preventDefault();
    const schema =
      kind === "building"
        ? buildingForm
        : kind === "block"
          ? blockForm
          : kind === "floor"
            ? floorForm
            : unitForm;
    const result = schema.safeParse(draft);
    if (!result.success) {
      setErrors(
        Object.fromEntries(
          result.error.issues.map((issue) => [
            String(issue.path[0]),
            issue.message,
          ]),
        ),
      );
      return;
    }
    setErrors({});
    setReview(true);
  }
  function confirm() {
    setSaving(true);
    try {
      save(draft);
    } catch (error) {
      setErrors({
        form:
          error instanceof Error
            ? error.message
            : "Unable to save this demo change.",
      });
      setReview(false);
    } finally {
      setSaving(false);
    }
  }
  const nameLabel =
    kind === "building"
      ? "Building name"
      : kind === "block"
        ? "Block name"
        : kind === "floor"
          ? "Floor label"
          : "Unit number";
  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <p className="text-sm leading-6 text-muted-foreground">
        Demo-only {kind} form. Nothing is persisted. Required labels identify
        the prototype record; pending business catalogs are not enforced.
      </p>
      {Object.keys(errors).length > 0 && (
        <div
          role="alert"
          className="rounded-md border border-danger p-3 text-sm text-danger"
        >
          {errors.form ?? "Review the highlighted fields."}
        </div>
      )}
      <label className="block space-y-2 text-sm font-medium">
        {nameLabel} (required)
        <input
          autoFocus
          className={controlClass}
          value={draft.name}
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? "name-error" : undefined}
          onChange={(e) => {
            setDraft({ ...draft, name: e.target.value });
            setReview(false);
          }}
        />
        {errors.name && (
          <span id="name-error" className="block text-danger">
            {errors.name}
          </span>
        )}
      </label>
      {kind === "building" && (
        <label className="block space-y-2 text-sm font-medium">
          Location (optional demo text)
          <input
            className={controlClass}
            value={draft.location}
            onChange={(e) => {
              setDraft({ ...draft, location: e.target.value });
              setReview(false);
            }}
          />
        </label>
      )}
      {kind === "floor" && (
        <label className="block space-y-2 text-sm font-medium">
          Block (optional)
          <select
            className={controlClass}
            value={draft.blockId}
            onChange={(e) => {
              setDraft({ ...draft, blockId: e.target.value });
              setReview(false);
            }}
          >
            <option value="">No block · directly in building</option>
            {blocks.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === "unit" && (
        <>
          <label className="block space-y-2 text-sm font-medium">
            Floor (required)
            <select
              className={controlClass}
              value={draft.floorId}
              aria-invalid={!!errors.floorId}
              aria-describedby={errors.floorId ? "floor-error" : undefined}
              onChange={(e) => {
                setDraft({ ...draft, floorId: e.target.value });
                setReview(false);
              }}
            >
              <option value="">Choose a floor</option>
              {floors.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name} ·{" "}
                  {blocks.find((block) => block.id === row.blockId)?.name ??
                    "No block"}
                </option>
              ))}
            </select>
            {errors.floorId && (
              <span id="floor-error" className="block text-danger">
                Choose a floor.
              </span>
            )}
          </label>
          <p className="text-xs leading-5 text-muted-foreground">
            Unit numbers must be unique across this building, including other
            floors and blocks. Demo comparison trims outer spaces, normalizes
            Unicode NFC and lowercases; punctuation and leading zeros stay
            distinct. Database parity remains a later review gate.
          </p>
        </>
      )}
      {review && (
        <div
          role="status"
          className="rounded-lg border bg-surface-muted p-4 text-sm leading-6"
        >
          <strong>Review demo-only change</strong>
          <p>
            {nameLabel}: {draft.name}
          </p>
          <p>Save this change in memory? Refresh will discard it.</p>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        {review ? (
          <Button
            key="confirm"
            type="button"
            disabled={saving}
            onClick={(event) => {
              event.preventDefault();
              confirm();
            }}
          >
            {saving ? "Saving demo…" : "Confirm demo save"}
          </Button>
        ) : (
          <Button key="review" type="submit">
            Review demo change
          </Button>
        )}
        <button
          type="button"
          className="min-h-11 px-4 text-sm"
          onClick={cancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
