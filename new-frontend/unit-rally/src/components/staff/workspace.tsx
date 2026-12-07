"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  listStaff,
  changeStaff,
  getDashboard,
} from "@/app/secure/team/actions";
import {
  staffCommand,
  type StaffCommand,
  type StaffPage,
  type DashboardData,
} from "@/lib/staff/contracts";
import {
  Button,
  controlClass,
  DemoDialog,
  EmptyState,
} from "@/components/ui/demo-controls";
const realTransport = {
  list: listStaff,
  mutate: changeStaff,
  overview: getDashboard,
};
export function StaffWorkspace({
  companyId,
  propertyId: initialProperty = "",
  delegated = false,
  transport = realTransport,
  demo = false,
}: {
  companyId: string;
  propertyId?: string;
  delegated?: boolean;
  transport?: typeof realTransport;
  demo?: boolean;
}) {
  const [propertyId, setProperty] = useState(initialProperty),
    [targetId, setTarget] = useState(""),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [revision, setRevision] = useState(0),
    [data, setData] = useState<StaffPage | null>(null),
    [message, setMessage] = useState(""),
    [pending, start] = useTransition(),
    [uncertain, setUncertain] = useState(false);
  const [draft, setDraft] = useState<Partial<StaffCommand> | null>(null),
    [review, setReview] = useState(false),
    [noEnd, setNoEnd] = useState(false),
    [details, setDetails] = useState<StaffPage["members"][number] | null>(null);
  const [invitationSearch, setInvitationSearch] = useState("");
  const [invitationStatus, setInvitationStatus] = useState("");
  useEffect(() => {
    let current = true;
    start(async () => {
      try {
        const r = await transport.list({
          companyId,
          mode: delegated ? "property" : "company",
          propertyId: propertyId || null,
          targetId: delegated ? targetId || null : null,
          search,
          page,
          pageSize: 20,
        });
        if (!current) return;
        if (r.ok) setData(r.value);
        else {
          setData(null);
          setMessage(r.message);
        }
      } catch {
        if (current) {
          setData(null);
          setMessage("Unable to load staff access. Refresh or sign in again.");
        }
      }
    });
    return () => {
      current = false;
    };
  }, [
    companyId,
    delegated,
    propertyId,
    targetId,
    search,
    page,
    revision,
    transport,
  ]);
  function open(
    operation: StaffCommand["operation"],
    values: Partial<StaffCommand> = {},
  ) {
    setDraft({
      companyId,
      requestId: crypto.randomUUID(),
      operation,
      propertyId: ["suspend", "resume", "revoke"].includes(operation)
        ? null
        : propertyId || null,
      delegated,
      ...values,
    });
    setNoEnd(false);
    setReview(false);
    setMessage("");
  }
  const submitting = useRef(false);
  function save() {
    if (!draft || pending || uncertain || submitting.current) return;
    const parsed = staffCommand.safeParse({
      ...draft,
      ...(["assign", "invite"].includes(draft.operation ?? "")
        ? { validTo: noEnd ? null : draft.validTo }
        : {}),
    });
    if (!parsed.success) {
      setMessage(parsed.error.issues.map((i) => i.message).join(" "));
      return;
    }
    if (!review) {
      setReview(true);
      return;
    }
    submitting.current = true;
    start(async () => {
      try {
        const r = await transport.mutate(parsed.data);
        if (r.ok) {
          setDraft(null);
          setDetails(null);
          setMessage(
            demo
              ? "Demo-only change saved. No email sent."
              : "Access change saved.",
          );
          setRevision((n) => n + 1);
        } else {
          setMessage(r.message);
          setReview(false);
          if (r.code === "uncertain") setUncertain(true);
        }
      } catch {
        setUncertain(true);
        setMessage(
          "Operation unconfirmed. Reload and reconcile before retrying.",
        );
      } finally {
        submitting.current = false;
      }
    });
  }
  const edit = (
    label: string,
    key: "recipient" | "reason" | "validFrom" | "validTo" | "expiresAt",
  ) => (
    <label className="block space-y-2">
      {label}
      <input
        className={controlClass}
        value={draft?.[key] ?? ""}
        onChange={(e) => {
          setDraft({ ...draft, [key]: e.target.value });
          setReview(false);
        }}
      />
    </label>
  );
  return (
    <section className="staff-workspace mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {delegated ? "Delegated property access" : "Staff and invitations"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {demo
            ? "Demo-only synthetic staff · resets on refresh · no email delivery"
            : "Minimal company access profiles; sensitive staff data is excluded."}
        </p>
      </div>
      <nav
        aria-label="Staff workspace sections"
        className="flex flex-wrap gap-2 border-b pb-3 text-sm"
      >
        <a
          className="min-h-11 rounded-lg bg-primary px-4 py-3 font-medium"
          href="#staff-directory"
        >
          Staff directory
        </a>
        <a
          className="min-h-11 rounded-lg border bg-surface px-4 py-3"
          href="#pending-invitations"
        >
          Pending invitations
        </a>
        <a
          className="min-h-11 rounded-lg border bg-surface px-4 py-3"
          href="#available-roles"
        >
          Roles & permissions
        </a>
      </nav>
      <div className="grid gap-4 rounded-2xl border bg-surface p-5 sm:grid-cols-2">
        <label>
          Property context
          <select
            className={controlClass}
            value={propertyId}
            onChange={(e) => {
              setProperty(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Choose a property</option>
            {data?.properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {delegated ? (
          <label>
            Exact membership reference
            <input
              className={controlClass}
              value={targetId}
              onChange={(e) => {
                setTarget(e.target.value);
                setPage(1);
              }}
              placeholder="UUID supplied for this assignment"
            />
          </label>
        ) : (
          <label>
            Search staff
            <input
              className={controlClass}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </label>
        )}
      </div>
      {delegated && (
        <p className="text-sm">
          This resolver does not provide a company directory. Self-targeting,
          company roles and operations outside the recorded ceiling are denied.
        </p>
      )}
      {message && (
        <p role="status" className="rounded-md border p-4">
          {message}
        </p>
      )}
      {pending && <p role="status">Loading current permissions…</p>}
      {!data && !pending && (
        <EmptyState title="Staff workspace unavailable">
          Security activation or an applicable company/delegation grant is
          required.
        </EmptyState>
      )}
      {data && !pending && (
        <>
          <div className="flex flex-wrap gap-3">
            {data.capabilities.invite && (
              <Button
                variant="primary"
                disabled={
                  pending ||
                  uncertain ||
                  (delegated && !propertyId) ||
                  data.roles.length === 0
                }
                onClick={() => open("invite")}
              >
                Invite staff
              </Button>
            )}
            <Button
              disabled={pending}
              onClick={() => setRevision((n) => n + 1)}
            >
              Refresh access
            </Button>
          </div>
          <div
            id="staff-directory"
            className="scroll-mt-5 divide-y overflow-hidden rounded-2xl border bg-surface"
          >
            {data.members.map((m) => (
              <article
                className="space-y-3 p-5 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-x-6"
                key={m.id}
              >
                <h2 className="font-semibold">{m.displayName}</h2>
                <p className="text-sm">
                  Access: {m.state} · Version {m.version}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => setDetails(m)}>Details</Button>
                  {data.capabilities.assign && m.state === "active" && (
                    <Button
                      disabled={
                        pending ||
                        uncertain ||
                        !propertyId ||
                        !data.roles.length
                      }
                      onClick={() =>
                        open("assign", {
                          membershipId: m.id,
                          expectedVersion: m.version,
                        })
                      }
                    >
                      Assign property role
                    </Button>
                  )}
                  {data.capabilities.manage && m.state !== "revoked" && (
                    <>
                      <Button
                        disabled={pending || uncertain}
                        onClick={() =>
                          open(m.state === "suspended" ? "resume" : "suspend", {
                            membershipId: m.id,
                            expectedVersion: m.version,
                          })
                        }
                      >
                        {m.state === "suspended"
                          ? "Resume access"
                          : "Suspend access"}
                      </Button>
                      <Button
                        disabled={pending || uncertain}
                        onClick={() =>
                          open("revoke", {
                            membershipId: m.id,
                            expectedVersion: m.version,
                          })
                        }
                      >
                        Revoke membership
                      </Button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
          {data.members.length === 0 && (
            <EmptyState
              title={
                delegated
                  ? "No exact eligible target selected"
                  : "No matching staff"
              }
            >
              {delegated
                ? "Enter an exact active membership reference. No broad staff search is available."
                : "Adjust the search or invite an explicitly permitted role."}
            </EmptyState>
          )}
          {!delegated && (
            <div className="flex items-center gap-4">
              <Button
                disabled={pending || page === 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </Button>
              <span>
                Page {page} · {data.total} staff
              </span>
              <Button
                disabled={pending || page * data.pageSize >= data.total}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          )}
          <section
            id="pending-invitations"
            className="scroll-mt-5 space-y-3 rounded-2xl border bg-surface p-5"
          >
            <h2 className="text-lg font-semibold">Invitations</h2>
            <p className="text-sm">
              Latest 50 visible invitation intents. Delivery is not activated;
              pending does not mean delivered or verified.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                Search invitations
                <input
                  className={controlClass}
                  value={invitationSearch}
                  onChange={(e) => setInvitationSearch(e.target.value)}
                  placeholder="Recipient or role"
                />
              </label>
              <label className="text-sm">
                Invitation status
                <select
                  className={controlClass}
                  value={invitationStatus}
                  onChange={(e) => setInvitationStatus(e.target.value)}
                >
                  <option value="">All statuses</option>
                  {[
                    "pending",
                    "expired",
                    "accepted",
                    "cancelled",
                    "superseded",
                  ].map((s) => (
                    <option value={s} key={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {data.invitations.length === 0 && (
              <EmptyState title="No visible invitations">
                No email is sent from this demo.
              </EmptyState>
            )}
            {data.invitations
              .filter(
                (i) =>
                  (!invitationStatus || i.state === invitationStatus) &&
                  (i.recipient + " " + i.roleName)
                    .toLowerCase()
                    .includes(invitationSearch.toLowerCase()),
              )
              .map((i) => (
                <article
                  key={i.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-surface p-4"
                >
                  <div>
                    <h3 className="font-semibold">{i.recipient}</h3>
                    <p className="text-sm">
                      {i.roleName} · {i.state} · Expires {i.expiresAt}
                    </p>
                  </div>
                  {data.capabilities.invite &&
                    ["pending", "expired"].includes(i.state) && (
                      <div className="flex gap-2">
                        <Button
                          disabled={pending || uncertain}
                          onClick={() =>
                            open("resend", {
                              invitationId: i.id,
                              propertyId: i.propertyId,
                            })
                          }
                        >
                          Resend invitation
                        </Button>
                        <Button
                          disabled={pending || uncertain}
                          onClick={() =>
                            open("cancel", {
                              invitationId: i.id,
                              propertyId: i.propertyId,
                            })
                          }
                        >
                          Cancel invitation
                        </Button>
                      </div>
                    )}
                </article>
              ))}
            {data.invitations.length > 0 &&
              !data.invitations.some(
                (i) =>
                  (!invitationStatus || i.state === invitationStatus) &&
                  (i.recipient + " " + i.roleName)
                    .toLowerCase()
                    .includes(invitationSearch.toLowerCase()),
              ) && (
                <EmptyState title="No matching invitations">
                  Clear the recipient or status filter.
                </EmptyState>
              )}
          </section>
          <section
            id="available-roles"
            className="scroll-mt-5 space-y-4 rounded-2xl border bg-surface p-5"
          >
            <h2 className="text-lg font-semibold">Roles & permissions</h2>
            <p className="text-sm leading-6 text-muted-foreground">
              Only roles returned for this authorized scope are selectable. A
              role title does not grant company-wide access. Detailed policy
              defaults remain subject to approval.
            </p>
            <div className="flex flex-wrap gap-2">
              {data.roles.map((role) => (
                <span
                  className="rounded-lg border bg-surface-muted px-3 py-2 text-sm"
                  key={role.id}
                >
                  {role.name}
                </span>
              ))}
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              {Object.entries(data.capabilities).map(([key, value]) => (
                <div
                  className="flex justify-between rounded-lg border p-3"
                  key={key}
                >
                  <dt className="capitalize">{key}</dt>
                  <dd
                    className={value ? "text-success" : "text-muted-foreground"}
                  >
                    {value ? "Available in this scope" : "Not permitted"}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="rounded-lg border p-4 text-sm">
            <h2 className="font-semibold">Activity visibility</h2>
            <p>
              Access states and grant history are shown above. Audit browsing
              remains disabled until the audience and field policy is approved.
            </p>
          </section>
        </>
      )}
      {details && (
        <DemoDialog
          title="Staff details and assigned properties"
          close={() => setDetails(null)}
        >
          <h2 className="font-semibold">{details.displayName}</h2>
          <p>Access: {details.state}</p>
          {details.grants.map((g) => (
            <div className="mt-4 rounded-md border p-3 text-sm" key={g.id}>
              <p>
                {g.propertyName ?? "Explicit company scope"} · {g.roleName} ·{" "}
                {g.state}
              </p>
              <p>
                {g.validFrom} → {g.validTo ?? "Explicit open end"}
              </p>
              {g.propertyId &&
                g.state !== "revoked" &&
                data?.capabilities.assign && (
                  <Button
                    disabled={pending || uncertain}
                    onClick={() => {
                      setDetails(null);
                      open("remove", {
                        grantId: g.id,
                        propertyId: g.propertyId,
                      });
                    }}
                  >
                    Remove property role
                  </Button>
                )}
            </div>
          ))}
          {details.grants.length === 0 && (
            <p className="mt-3">No visible role grants.</p>
          )}
        </DemoDialog>
      )}
      {draft && (
        <DemoDialog
          title={`${draft.operation} staff access`}
          close={() => {
            if (!pending) setDraft(null);
          }}
        >
          <form
            className="space-y-4 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            {draft.operation === "invite" &&
              edit("Recipient email", "recipient")}
            {["invite", "assign"].includes(draft.operation ?? "") && (
              <>
                <label className="block">
                  Approved role for this scope
                  <select
                    className={controlClass}
                    value={draft.roleId ?? ""}
                    onChange={(e) => {
                      setDraft({ ...draft, roleId: e.target.value });
                      setReview(false);
                    }}
                  >
                    <option value="">Select an explicit role</option>
                    {data?.roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
                {edit("Grant starts (ISO 8601 with timezone)", "validFrom")}
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    checked={noEnd}
                    onChange={(e) => {
                      setNoEnd(e.target.checked);
                      setReview(false);
                    }}
                  />
                  Explicitly allow no grant end date
                </label>
                {!noEnd &&
                  edit("Grant ends (ISO 8601 with timezone)", "validTo")}
              </>
            )}
            {["invite", "resend"].includes(draft.operation ?? "") &&
              edit(
                "Invitation expires (ISO 8601, maximum reviewed 24-hour bound)",
                "expiresAt",
              )}
            {["suspend", "resume", "revoke"].includes(draft.operation ?? "") &&
              edit("Reason", "reason")}
            {review && (
              <p role="status" className="rounded-md border p-3">
                Confirm {draft.operation}?{" "}
                {demo
                  ? "Demo-only; refresh discards it. No email is sent."
                  : "This changes authorized access and is audited. Existing sessions do not override revoked permissions."}
              </p>
            )}
            {message && <p role="alert">{message}</p>}
            <Button type="submit" disabled={pending || uncertain}>
              {pending
                ? "Saving…"
                : review
                  ? "Confirm access change"
                  : "Review access change"}
            </Button>
          </form>
        </DemoDialog>
      )}
    </section>
  );
}

export function RoleDashboard({
  companyId,
  view = "property",
  transport = realTransport,
  demo = false,
}: {
  companyId: string;
  view?: "executive" | "property";
  transport?: typeof realTransport;
  demo?: boolean;
}) {
  const [property, setProperty] = useState(""),
    [data, setData] = useState<DashboardData | null>(null),
    [options, setOptions] = useState<DashboardData["properties"]>([]),
    [message, setMessage] = useState(""),
    [pending, start] = useTransition(),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    start(async () => {
      try {
        const r = await transport.overview({
          companyId,
          view,
          propertyId: property || null,
        });
        if (!current) return;
        if (r.ok) {
          setData(r.value);
          setMessage("");
          if (!property) setOptions(r.value.properties);
        } else {
          setData(null);
          setOptions([]);
          setMessage(r.message);
        }
      } catch {
        if (current) {
          setData(null);
          setOptions([]);
          setMessage("Unable to load an authorized overview.");
        }
      }
    });
    return () => {
      current = false;
    };
  }, [companyId, view, property, transport, revision]);
  const link = (id: string, kind: "building" | "unit") =>
    demo
      ? `/building-integration-demo?propertyId=${id}&kind=${kind}`
      : `/secure/buildings?companyId=${companyId}&propertyId=${id}&kind=${kind}`;
  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {view === "executive" ? "Executive overview" : "Property overview"}
        </h1>
        <p className="mt-2 text-sm">
          {demo
            ? "Synthetic permission fixture — not live operational data."
            : "Counts reflect only active records you may read."}
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <label>
          Authorized property
          <select
            className={controlClass}
            value={property}
            onChange={(e) => setProperty(e.target.value)}
          >
            <option value="">All permitted properties</option>
            {options.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <Button disabled={pending} onClick={() => setRevision((n) => n + 1)}>
          Refresh overview
        </Button>
      </div>
      {pending && <p role="status">Loading authorized counts…</p>}
      {message && <p role="alert">{message}</p>}
      {data && !pending && (
        <>
          <p className="text-xs text-muted-foreground">
            As of {data.asOf} · refresh after access or record changes
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <a
              href="#authorized-properties"
              className="rounded-lg border bg-surface p-6"
            >
              <h2 className="font-semibold">Active buildings</h2>
              <p
                className="mt-2 text-3xl font-semibold"
                data-testid="building-count"
              >
                {data.activeBuildings}
              </p>
            </a>
            <a
              href="#registered-units"
              className="rounded-lg border bg-surface p-6"
            >
              <h2 className="font-semibold">Registered active units</h2>
              <p
                className="mt-2 text-3xl font-semibold"
                data-testid="unit-count"
              >
                {data.activeUnits ?? "Not permitted"}
              </p>
              <p className="mt-2 text-xs">
                Only properties with current unit-read permission are counted.
              </p>
            </a>
          </div>
          <section id="authorized-properties" className="space-y-3 scroll-mt-6">
            <h2 className="text-lg font-semibold">
              Authorized building overview
            </h2>
            {data.properties.length === 0 && (
              <EmptyState title="No authorized active buildings">
                Zero is an authorized count; it is not occupancy data.
              </EmptyState>
            )}
            {data.properties.map((p) => (
              <article
                key={p.id}
                className="flex flex-wrap justify-between gap-3 rounded-lg border bg-surface p-4"
              >
                <h3 className="font-semibold">{p.name}</h3>
                <Link
                  href={link(p.id, "building")}
                  className="text-primary underline"
                >
                  Open building
                </Link>
              </article>
            ))}
          </section>
          <section id="registered-units" className="space-y-3 scroll-mt-6">
            <h2 className="text-lg font-semibold">
              Registered units by authorized building
            </h2>
            {data.properties
              .filter((p) => p.units !== null)
              .map((p) => (
                <article
                  key={p.id}
                  className="flex flex-wrap justify-between gap-3 rounded-lg border bg-surface p-4"
                >
                  <p>
                    {p.name} · {p.units} registered active units
                  </p>
                  <Link
                    className="text-primary underline"
                    href={link(p.id, "unit")}
                  >
                    View units
                  </Link>
                </article>
              ))}
          </section>
          <p className="rounded-md border p-4 text-sm">
            Recent audit activity is unavailable pending audience-policy
            approval. No occupancy, billing, maintenance or revenue metrics are
            shown.
          </p>
        </>
      )}
    </section>
  );
}
