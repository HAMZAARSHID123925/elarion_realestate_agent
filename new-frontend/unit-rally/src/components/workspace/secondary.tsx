"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  History,
  UserRound,
  Settings,
  ShieldCheck,
  Building2,
  Mail,
} from "lucide-react";
import { useDemoBuildings } from "@/components/buildings/demo-provider";
import { WorkspaceHeading } from "./portfolio";
import {
  Button,
  EmptyState,
  controlClass,
} from "@/components/ui/demo-controls";
export function ActivityPage() {
  const { activity } = useDemoBuildings();
  const [search, setSearch] = useState(""),
    [kind, setKind] = useState(""),
    [page, setPage] = useState(1);
  const rows = activity.filter(
    (a) =>
      (a.label + " " + a.record).toLowerCase().includes(search.toLowerCase()) &&
      (!kind || a.label.endsWith(kind)),
  );
  return (
    <div className="space-y-6">
      <WorkspaceHeading
        title="Activity"
        description="Operational changes made in this demo session. This is not the protected database audit log."
      />
      <div className="grid gap-4 rounded-2xl border bg-surface p-5 sm:grid-cols-2">
        <label className="text-sm">
          Search activity
          <input
            className={controlClass}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Record or action"
          />
        </label>
        <label className="text-sm">
          Record type
          <select
            className={controlClass}
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All record types</option>
            {["building", "block", "floor", "unit"].map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
      </div>
      <section className="overflow-hidden rounded-2xl border bg-surface">
        {rows.slice((page - 1) * 20, page * 20).map((a) => (
          <article
            key={a.id}
            className="flex items-start gap-4 border-b p-5 last:border-0"
          >
            <span className="rounded-full bg-surface-muted p-3">
              <History className="size-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-medium">{a.label}</h2>
              <p className="mt-1 text-sm">{a.record}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                Demo explorer ·{" "}
                {new Date(a.at).toLocaleString("en-PK", {
                  timeZone: "Asia/Karachi",
                })}{" "}
                PKT
              </p>
            </div>
          </article>
        ))}
        {!rows.length && (
          <div className="p-5">
            <EmptyState
              title={
                activity.length
                  ? "No matching activity"
                  : "No activity this session"
              }
            >
              Add or edit a demo building, floor or unit. No historic or
              privileged audit records are loaded.
            </EmptyState>
          </div>
        )}
      </section>
      <div className="flex items-center justify-between text-sm">
        <p>
          {rows.length} events · Page {page}
        </p>
        <div className="flex gap-2">
          <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <Button
            disabled={page * 20 >= rows.length}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Staff permission fixtures are isolated from this building-demo session.
        Their access history remains in{" "}
        <Link href="/staff-demo" className="underline">
          Staff & Access
        </Link>
        . Live audit browsing remains disabled pending audience-policy approval.
      </p>
    </div>
  );
}
const tabs = [
  { id: "company", label: "Company profile", icon: Building2 },
  { id: "workspace", label: "Workspace preferences", icon: Settings },
  { id: "profile", label: "User profile", icon: UserRound },
  { id: "account", label: "Account & security", icon: ShieldCheck },
  { id: "access", label: "Staff access", icon: Mail },
];
export function SettingsPage({ tab = "company" }: { tab?: string }) {
  const selected = tabs.some((t) => t.id === tab) ? tab : "company";
  const [notice, setNotice] = useState(""),
    [dirty, setDirty] = useState(false);
  const [name, setName] = useState("UnitRally demonstration"),
    [person, setPerson] = useState("Demo explorer"),
    [format, setFormat] = useState("24");
  function save(e: FormEvent) {
    e.preventDefault();
    setDirty(false);
    setNotice(
      "Demo-only preferences applied to this screen. Nothing was sent to a server; refresh resets these values.",
    );
  }
  return (
    <div className="space-y-6">
      <WorkspaceHeading
        title="Settings"
        description="Workspace, profile and security preferences. This is an isolated presentation demo; live account settings are not activated."
      />
      <nav
        aria-label="Settings sections"
        className="flex flex-wrap gap-2 border-b pb-3"
      >
        {tabs.map((t) => (
          <Link
            href={"/settings/" + t.id}
            key={t.id}
            aria-current={selected === t.id ? "page" : undefined}
            className={
              "flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm " +
              (selected === t.id ? "bg-primary font-semibold" : "bg-surface")
            }
          >
            <t.icon className="size-4" />
            {t.label}
          </Link>
        ))}
      </nav>
      {notice && (
        <p role="status" className="rounded-lg border bg-surface p-4 text-sm">
          {notice}
        </p>
      )}
      {["company", "profile", "workspace"].includes(selected) ? (
        <form
          key={selected}
          onSubmit={save}
          className="max-w-3xl rounded-2xl border bg-surface p-6 sm:p-8"
        >
          <h2 className="text-lg font-semibold">
            {tabs.find((t) => t.id === selected)?.label}
          </h2>
          <p className="mt-2 mb-6 text-sm text-muted-foreground">
            Required fields are marked. Edits are demo-only, not company or
            account updates.
          </p>
          <div className="space-y-5">
            {selected === "company" && (
              <>
                <label className="block text-sm">
                  Company display name (required)
                  <input
                    className={controlClass}
                    required
                    maxLength={200}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setDirty(true);
                    }}
                  />
                </label>
                <label className="block text-sm">
                  Contact email (optional demo field)
                  <input
                    className={controlClass}
                    type="email"
                    placeholder="team@example.com"
                    onChange={() => setDirty(true)}
                  />
                </label>
                <label className="block text-sm">
                  Address (optional)
                  <textarea
                    className={controlClass}
                    rows={3}
                    onChange={() => setDirty(true)}
                  />
                </label>
              </>
            )}
            {selected === "profile" && (
              <>
                <label className="block text-sm">
                  Display name (required)
                  <input
                    className={controlClass}
                    required
                    value={person}
                    onChange={(e) => {
                      setPerson(e.target.value);
                      setDirty(true);
                    }}
                  />
                </label>
                <div className="rounded-lg bg-surface-muted p-4 text-sm">
                  <p>No authenticated email or verified account is loaded.</p>
                  <Link
                    href="/login"
                    className="mt-2 block text-primary underline"
                  >
                    Sign in to your company account
                  </Link>
                </div>
              </>
            )}
            {selected === "workspace" && (
              <>
                <label className="block text-sm">
                  Language
                  <input className={controlClass} value="English" readOnly />
                </label>
                <label className="block text-sm">
                  Time display
                  <select
                    className={controlClass}
                    value={format}
                    onChange={(e) => {
                      setFormat(e.target.value);
                      setDirty(true);
                    }}
                  >
                    <option value="24">24-hour clock</option>
                    <option value="12">12-hour clock</option>
                  </select>
                </label>
                <p className="text-sm text-muted-foreground">
                  Building-local display example: Asia/Karachi (PKT). No company
                  timezone configuration is changed here.
                </p>
              </>
            )}
            <div className="flex flex-wrap items-center gap-3 border-t pt-5">
              <Button type="submit">Apply demo preferences</Button>
              <button
                type="reset"
                className="min-h-11 rounded-lg border px-4 text-sm"
                onClick={() => {
                  setName("UnitRally demonstration");
                  setPerson("Demo explorer");
                  setFormat("24");
                  setDirty(false);
                  setNotice("");
                }}
              >
                Reset demo preferences
              </button>
              {dirty && (
                <span className="text-xs text-warning">
                  Unsaved demo changes
                </span>
              )}
            </div>
          </div>
        </form>
      ) : (
        <section className="max-w-3xl rounded-2xl border bg-surface p-6 sm:p-8">
          <ShieldCheck className="mb-5 size-7 text-primary" />
          <h2 className="text-lg font-semibold">
            {selected === "account"
              ? "Your account security"
              : "Staff access and permissions"}
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {selected === "account"
              ? "No live session is loaded in this demo. Sign in and password recovery use the existing protected authentication configuration; they remain unavailable until security activation."
              : "Role titles do not confer access. Use the explicitly scoped staff fixture to review invitations, assignments and revocation. No production role defaults are changed."}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              className="inline-flex min-h-11 items-center rounded-lg border px-4 text-sm font-medium"
              href={selected === "account" ? "/login" : "/staff-demo"}
            >
              {selected === "account" ? "Open sign-in" : "Open Staff & Access"}
            </Link>
            <Link
              className="inline-flex min-h-11 items-center rounded-lg border px-4 text-sm font-medium"
              href={
                selected === "account" ? "/reset-password" : "/operations-demo"
              }
            >
              {selected === "account"
                ? "Password recovery"
                : "Review scoped dashboards"}
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
