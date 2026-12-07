"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { listBuildings, mutateBuilding } from "@/app/secure/buildings/actions";
import {
  fieldsSchema,
  mutationSchema,
  type BuildingFields,
  type BuildingPage,
  type BuildingRecord,
  type EntityKind,
} from "@/lib/buildings/contracts";
import {
  Button,
  controlClass,
  DemoDialog,
  EmptyState,
} from "@/components/ui/demo-controls";

const blank: BuildingFields = {
  ...fieldsSchema.parse({ name: "placeholder" }),
  name: "",
};
const persistentTransport = { list: listBuildings, mutate: mutateBuilding };
async function safeList(transport: typeof persistentTransport, input: unknown) {
  try {
    return await transport.list(input);
  } catch {
    return {
      ok: false as const,
      code: "unavailable" as const,
      message: "Unable to load authorized records. Refresh or sign in again.",
    };
  }
}
async function safeMutate(
  transport: typeof persistentTransport,
  input: unknown,
) {
  try {
    return await transport.mutate(input);
  } catch {
    return {
      ok: false as const,
      code: "uncertain" as const,
      message:
        "The operation could not be confirmed. Reload and reconcile this record before retrying.",
    };
  }
}
/** Persistent transport by default. The explicit demo route injects a fixture;
 * a failed live request can never select it. */
export function PersistentBuildingsWorkspace({
  companyId,
  transport = persistentTransport,
  demo = false,
  initialKind = "building",
  initialPropertyId = "",
  embedded = false,
}: {
  companyId: string;
  transport?: typeof persistentTransport;
  demo?: boolean;
  initialKind?: EntityKind;
  initialPropertyId?: string;
  embedded?: boolean;
}) {
  const [kind, setKind] = useState<EntityKind>(initialKind);
  const [propertyId, setPropertyId] = useState(initialPropertyId);
  const [properties, setProperties] = useState<BuildingRecord[]>([]);
  const [blocks, setBlocks] = useState<BuildingRecord[]>([]);
  const [floors, setFloors] = useState<BuildingRecord[]>([]);
  const [data, setData] = useState<BuildingPage | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"active" | "archived" | "all">("active");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const [editor, setEditor] = useState<{
    row: BuildingRecord | null;
    operation: "create" | "update" | "archive" | "restore";
  } | null>(null);
  const [fields, setFields] = useState<BuildingFields>(blank);
  const [reason, setReason] = useState("");
  const [review, setReview] = useState(false);
  const [draftId, setDraftId] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [detail, setDetail] = useState<BuildingRecord | null>(null);
  useEffect(() => {
    let current = true;
    startTransition(async () => {
      if (kind !== "building" && !propertyId) {
        if (current) setData(null);
        return;
      }
      const result = await safeList(transport, {
        companyId,
        kind,
        propertyId: propertyId || null,
        search,
        status,
        page,
        pageSize: 20,
      });
      if (!current) return;
      if (result.ok) {
        setData(result.value);
        setMessage((message) => (message === "Change saved." ? message : ""));
      } else {
        setData(null);
        setMessage(result.message);
      }
    });
    return () => {
      current = false;
    };
  }, [companyId, kind, propertyId, search, status, page, revision, transport]);
  // Parent options are authorized, active, paginated server results. Never use
  // the demo's parent IDs. Every mutation rechecks ancestry at the DB boundary.
  useEffect(() => {
    let current = true;
    async function options(k: EntityKind) {
      const rows: BuildingRecord[] = [];
      for (let p = 1; ; p++) {
        const result = await safeList(transport, {
          companyId,
          kind: k,
          propertyId: k === "building" ? null : propertyId || null,
          page: p,
          pageSize: 50,
        });
        if (!current || !result.ok) return [];
        rows.push(...result.value.items);
        if (
          rows.length >= result.value.total ||
          result.value.items.length === 0
        )
          return rows;
      }
    }
    startTransition(async () => {
      const permitted = await options("building");
      const blockOptions = propertyId ? await options("block") : [];
      const floorOptions = propertyId ? await options("floor") : [];
      if (current) {
        setProperties(permitted);
        setBlocks(blockOptions);
        setFloors(floorOptions);
      }
    });
    return () => {
      current = false;
    };
  }, [companyId, propertyId, revision, transport]);
  function open(
    row: BuildingRecord | null,
    operation: NonNullable<typeof editor>["operation"],
  ) {
    setEditor({ row, operation });
    setFields(row?.fields ?? { ...blank });
    setReason("");
    setReview(false);
    setMessage("");
    setDraftId(row?.id ?? crypto.randomUUID());
  }
  const submitting = useRef(false);
  function save() {
    if (!editor || pending || uncertain || submitting.current) return;
    const id = draftId;
    const command = {
      companyId,
      propertyId: kind === "building" ? id : propertyId,
      id,
      kind,
      operation: editor.operation,
      expectedVersion: editor.row?.version ?? 0,
      fields,
      ...(reason ? { reason } : {}),
    };
    const validated = mutationSchema.safeParse(command);
    if (!validated.success) {
      setMessage(validated.error.issues.map((i) => i.message).join(" "));
      return;
    }
    if (!review) {
      setReview(true);
      return;
    }
    submitting.current = true;
    startTransition(async () => {
      try {
        const result = await safeMutate(transport, validated.data);
        if (result.ok) {
          setEditor(null);
          setRevision((v) => v + 1);
          setMessage("Change saved.");
        } else {
          setMessage(result.message);
          setReview(false);
          if (result.code === "uncertain") setUncertain(true);
        }
      } finally {
        submitting.current = false;
      }
    });
  }
  const formField = (
    label: string,
    key: "name" | "location" | "unitType" | "areaUnit",
  ) => (
    <label className="block space-y-2">
      {label}
      <input
        className={controlClass}
        value={fields[key] ?? ""}
        onChange={(e) => {
          setFields({
            ...fields,
            [key]:
              e.target.value ||
              (key === "unitType" || key === "areaUnit" ? null : ""),
          });
          setReview(false);
        }}
      />
    </label>
  );
  const Region = embedded ? "section" : "main";
  return (
    <Region className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
      <div>
        <Link className="text-primary underline" href="/secure">
          Company workspace
        </Link>
        <h1 className="mt-4 text-2xl font-semibold">Building management</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {demo
            ? "Demo-only integration fixture · no persistence or authorization · refresh resets all changes."
            : "Persistent workspace · demo records are kept in a separate workspace."}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label>
          Permitted building
          <select
            className={controlClass}
            value={propertyId}
            onChange={(e) => {
              setPropertyId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All permitted buildings</option>
            {properties.map((r) => (
              <option key={r.id} value={r.id}>
                {r.fields.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Records
          <select
            className={controlClass}
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as EntityKind);
              setPage(1);
            }}
          >
            <option value="building">Buildings</option>
            <option value="block">Blocks</option>
            <option value="floor">Floors</option>
            <option value="unit">Units</option>
          </select>
        </label>
        <label>
          Search
          <input
            className={controlClass}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          Status
          <select
            className={controlClass}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as typeof status);
              setPage(1);
            }}
          >
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </select>
        </label>
      </div>
      {message && (
        <p role="status" className="rounded-md border p-4">
          {message}
        </p>
      )}
      {pending && <p role="status">Loading authorized records…</p>}
      {!pending && !data && (
        <EmptyState title="Workspace unavailable">
          Select a permitted building or ask your administrator about security
          activation.
        </EmptyState>
      )}
      {data && !pending && (
        <>
          <Button
            variant="primary"
            disabled={
              pending ||
              uncertain ||
              !data.canCreate ||
              (kind !== "building" && !propertyId)
            }
            onClick={() => open(null, "create")}
          >
            Add {kind}
          </Button>
          <div className="grid gap-4 md:grid-cols-2">
            {data.items.map((row) => (
              <article
                className="rounded-lg border bg-surface p-5"
                key={row.id}
              >
                <h2 className="text-lg font-semibold">{row.fields.name}</h2>
                <p className="mt-2 text-sm">
                  {row.archivedAt ? "Archived" : "Active"} · Version{" "}
                  {row.version}
                </p>
                {row.fields.location && (
                  <p className="mt-2 text-sm">{row.fields.location}</p>
                )}
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button onClick={() => setDetail(row)}>View details</Button>
                  {row.archivedAt ? (
                    row.capabilities.includes("restore") && (
                      <Button onClick={() => open(row, "restore")}>
                        Restore
                      </Button>
                    )
                  ) : (
                    <>
                      {row.capabilities.includes("update") && (
                        <Button onClick={() => open(row, "update")}>
                          Edit
                        </Button>
                      )}
                      {row.capabilities.includes("archive") && (
                        <Button onClick={() => open(row, "archive")}>
                          Archive
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
          {data.items.length === 0 && (
            <EmptyState title="No matching records">
              Change search or filters.
            </EmptyState>
          )}
          <div className="flex items-center gap-4">
            <Button
              disabled={pending || page === 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Button>
            <span>
              Page {page} · {data.total} authorized records
            </span>
            <Button
              disabled={pending || page * data.pageSize >= data.total}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </>
      )}
      {detail && (
        <DemoDialog
          title={`${detail.kind} details`}
          close={() => setDetail(null)}
        >
          <dl className="space-y-3 text-sm">
            {[
              [
                detail.kind === "unit" ? "Unit number" : "Name / label",
                detail.fields.name,
              ],
              ...(detail.kind === "building"
                ? [["Location", detail.fields.location || "Not supplied"]]
                : []),
              ...(detail.kind === "floor"
                ? [
                    [
                      "Block",
                      detail.fields.blockId
                        ? (blocks.find((b) => b.id === detail.fields.blockId)
                            ?.fields.name ?? "Archived or unavailable block")
                        : "No block",
                    ],
                    [
                      "Level number",
                      detail.fields.levelNumber ?? "Not supplied",
                    ],
                  ]
                : []),
              ...(detail.kind === "unit"
                ? [
                    [
                      "Floor",
                      floors.find((f) => f.id === detail.fields.floorId)?.fields
                        .name ?? "Archived or unavailable floor",
                    ],
                    ["Unit type", detail.fields.unitType ?? "Not supplied"],
                    [
                      "Area",
                      detail.fields.area === null
                        ? "Not supplied"
                        : `${detail.fields.area} ${detail.fields.areaUnit ?? ""}`,
                    ],
                  ]
                : []),
            ].map(([key, value]) => (
              <div key={key}>
                <dt className="font-semibold">{key}</dt>
                <dd className="break-words">{value ?? "Not supplied"}</dd>
              </div>
            ))}
            <div>
              <dt className="font-semibold">Version</dt>
              <dd>{detail.version}</dd>
            </div>
            <div>
              <dt className="font-semibold">Status</dt>
              <dd>{detail.archivedAt ? "Archived" : "Active"}</dd>
            </div>
          </dl>
        </DemoDialog>
      )}
      {editor && (
        <DemoDialog
          title={`${editor.operation} ${kind}`}
          close={() => {
            if (!pending) setEditor(null);
          }}
        >
          <form
            className="space-y-4 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            {["create", "update"].includes(editor.operation) && (
              <>
                {formField(
                  kind === "unit"
                    ? "Unit number (required)"
                    : "Name / label (required)",
                  "name",
                )}
                {kind === "building" &&
                  formField("Location (optional)", "location")}
                {kind === "floor" && (
                  <>
                    <label className="block">
                      Block (optional)
                      <select
                        className={controlClass}
                        value={fields.blockId ?? ""}
                        onChange={(e) => {
                          setFields({
                            ...fields,
                            blockId: e.target.value || null,
                          });
                          setReview(false);
                        }}
                      >
                        <option value="">No block</option>
                        {blocks.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.fields.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      Level number (optional)
                      <input
                        className={controlClass}
                        type="number"
                        value={fields.levelNumber ?? ""}
                        onChange={(e) => {
                          setFields({
                            ...fields,
                            levelNumber:
                              e.target.value === ""
                                ? null
                                : Number(e.target.value),
                          });
                          setReview(false);
                        }}
                      />
                    </label>
                  </>
                )}
                {kind === "unit" && (
                  <>
                    <label className="block">
                      Floor (required)
                      <select
                        className={controlClass}
                        value={fields.floorId ?? ""}
                        onChange={(e) => {
                          setFields({
                            ...fields,
                            floorId: e.target.value || null,
                          });
                          setReview(false);
                        }}
                      >
                        <option value="">Choose a floor</option>
                        {floors.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.fields.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {formField("Unit type (optional)", "unitType")}
                    <label className="block">
                      Area (optional)
                      <input
                        type="number"
                        step="any"
                        className={controlClass}
                        value={fields.area ?? ""}
                        onChange={(e) => {
                          setFields({
                            ...fields,
                            area:
                              e.target.value === ""
                                ? null
                                : Number(e.target.value),
                          });
                          setReview(false);
                        }}
                      />
                    </label>
                    {formField("Area unit (paired with area)", "areaUnit")}
                  </>
                )}
              </>
            )}
            {editor.operation === "archive" && (
              <label className="block">
                Archive reason (required)
                <textarea
                  className={controlClass}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    setReview(false);
                  }}
                />
              </label>
            )}
            {editor.operation === "restore" && (
              <p>
                Restore requires active ancestors and an available normalized
                identifier. No child records or grants are restored
                automatically.
              </p>
            )}
            {review && (
              <p role="status" className="rounded-md border p-3">
                Confirm {editor.operation} of {fields.name || kind}?{" "}
                {demo
                  ? "Demo-only change; refresh discards it."
                  : "This persistent operation will be audited."}
              </p>
            )}
            {message && <p role="alert">{message}</p>}
            <Button type="submit" disabled={pending || uncertain}>
              {pending
                ? "Saving…"
                : review
                  ? "Confirm change"
                  : "Review change"}
            </Button>
          </form>
        </DemoDialog>
      )}
    </Region>
  );
}
