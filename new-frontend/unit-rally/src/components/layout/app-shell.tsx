"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  Building2,
  LayoutDashboard,
  DoorOpen,
  ReceiptText,
  Users,
  History,
  Settings,
  Menu,
  X,
  Search,
  ChevronRight,
  CircleHelp,
  ShieldCheck,
} from "lucide-react";
import { LogoutButton } from "@/components/auth/logout-button";
import { DemoDialog } from "@/components/ui/demo-controls";
const links = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/buildings", label: "Buildings", icon: Building2 },
  { href: "/units", label: "Units", icon: DoorOpen },
  { href: "/staff-demo", label: "Staff & Access", icon: Users },
  { href: "/residents-demo", label: "Residents", icon: Users },
  { href: "/owners-demo", label: "Unit Owners", icon: Users },
  { href: "/occupancy-demo", label: "Occupancy", icon: DoorOpen },
  { href: "/billing-demo", label: "Billing", icon: ReceiptText },
  { href: "/activity", label: "Activity", icon: History },
  { href: "/settings", label: "Settings", icon: Settings },
];
export function AppShell({
  children,
  navigation,
  companyName,
}: {
  children: ReactNode;
  companyName?: string;
  navigation?: { href: string; label: string }[];
}) {
  const pathname = usePathname();
  const sidebar = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState(false),
    [search, setSearch] = useState(false),
    [query, setQuery] = useState(""),
    [help, setHelp] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sidebar.current
      ?.querySelector<HTMLButtonElement>(
        'button[aria-label="Close navigation"]',
      )
      ?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenu(false);
      }
      if (event.key !== "Tab") return;
      const targets = Array.from(
        sidebar.current?.querySelectorAll<HTMLElement>(
          "a[href], button:not(:disabled)",
        ) ?? [],
      ).filter((node) => node.getClientRects().length > 0);
      const first = targets[0],
        last = targets.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      }
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", keyboard);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", keyboard);
      previous?.focus();
    };
  }, [menu]);
  const current =
    links.find((l) => pathname.startsWith(l.href))?.label ??
    (pathname.includes("operations") ? "Scoped dashboards" : "Workspace");
  const items = navigation
    ? navigation.map((l) => ({ ...l, icon: ShieldCheck }))
    : links;
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      <a
        href="#main-content"
        className="sr-only top-3 left-3 z-50 rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground focus:not-sr-only focus:fixed"
      >
        Skip to content
      </a>
      {menu && (
        <button
          aria-label="Close navigation backdrop"
          onClick={() => setMenu(false)}
          className="fixed inset-0 z-30 bg-black/35 lg:hidden"
        />
      )}
      <aside
        id="workspace-sidebar"
        ref={sidebar}
        aria-label="Workspace sidebar"
        className={`${menu ? "flex" : "hidden"} fixed inset-y-0 left-0 z-40 w-[240px] flex-col bg-[#22291E] text-[#DDE2D5] lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-auto`}
      >
        <div className="flex items-center gap-3 px-6 pt-7 pb-6">
          <span className="flex size-9 items-center justify-center rounded-xl bg-[#D6F54A] text-[#22291E]">
            <Building2 className="size-5" aria-hidden="true" />
          </span>
          <div>
            <span className="text-xl font-semibold tracking-tight text-white">
              UnitRally
            </span>
            <p className="mt-0.5 text-[10px] tracking-[0.16em] uppercase">
              Residential operations
            </p>
          </div>
          <button
            className="ml-auto min-h-11 lg:hidden"
            aria-label="Close navigation"
            onClick={() => setMenu(false)}
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="mx-4 mb-7 rounded-xl border border-white/10 bg-white/5 p-3">
          <p className="mb-1 text-[10px] tracking-wider uppercase text-[#BDC5B2]">
            Current workspace
          </p>
          <p className="text-sm font-medium text-white">
            {navigation
              ? (companyName ?? "Authorized company context")
              : "UnitRally demonstration"}
          </p>
          <p className="mt-1 text-xs text-[#BDC5B2]">
            {navigation
              ? "Permission-scoped access"
              : "Synthetic environment · Pakistan"}
          </p>
        </div>
        <nav
          aria-label={navigation ? "Authorized navigation" : "Main navigation"}
          className="min-h-0 shrink space-y-1 overflow-y-auto px-4"
        >
          {items.map(({ href, label, icon: Icon }) => {
            const active =
              pathname === href ||
              (href !== "/dashboard" && pathname.startsWith(href + "/"));
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setMenu(false)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-3 text-sm transition-colors ${active ? "bg-[#D6F54A] font-semibold text-[#22291E]" : "text-[#DDE2D5] hover:bg-white/10 hover:text-white"}`}
              >
                <Icon className="size-[18px]" aria-hidden="true" />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto space-y-3 p-4 pt-8">
          {!navigation && (
            <Link
              href="/operations-demo"
              onClick={() => setMenu(false)}
              className="block rounded-lg border border-white/10 p-3 text-xs leading-5 hover:bg-white/5"
            >
              Explore scoped dashboards{" "}
              <ChevronRight className="ml-1 inline size-3" aria-hidden="true" />
            </Link>
          )}
          <button
            onClick={() => {
              setMenu(false);
              setHelp(true);
            }}
            className="flex min-h-11 w-full items-center gap-3 px-3 text-sm"
          >
            <CircleHelp className="size-4" aria-hidden="true" />
            Help & Support
          </button>
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#D6F54A] text-xs font-bold text-[#22291E]">
              UR
            </span>
            <div>
              <p className="text-sm font-medium text-white">
                {navigation ? "Secure workspace" : "Demo explorer"}
              </p>
              {navigation ? (
                <LogoutButton />
              ) : (
                <Link
                  className="text-xs underline-offset-4 hover:underline"
                  href="/login"
                >
                  Sign in to your company
                </Link>
              )}
            </div>
          </div>
        </div>
      </aside>
      <div className="min-w-0" inert={menu || undefined}>
        <div className="border-b bg-[#F0F1E5] px-5 py-2 text-[11px] text-[#586044] sm:px-8">
          {navigation
            ? "PROTECTED WORKSPACE · Current authorization applies to every operation"
            : "SYNTHETIC DEMO · No customer data · Changes reset on refresh"}
        </div>
        <header className="flex min-h-[72px] items-center justify-between gap-3 border-b bg-surface/90 px-5 sm:px-8">
          <button
            aria-label="Open navigation"
            aria-controls="workspace-sidebar"
            aria-expanded={menu}
            onClick={() => setMenu(true)}
            className="flex size-11 items-center justify-center rounded-lg border lg:hidden"
          >
            <Menu className="size-5" />
          </button>
          <p className="min-w-0 text-sm text-muted-foreground">
            <span className="hidden sm:inline">
              Workspace{" "}
              <ChevronRight className="mx-2 inline size-3" aria-hidden="true" />
            </span>
            <span className="font-medium text-foreground">
              {navigation ? "Authorized workspace" : current}
            </span>
          </p>
          {!navigation && (
            <button
              onClick={() => setSearch(true)}
              className="ml-auto flex min-h-11 items-center gap-3 rounded-lg border bg-surface px-3 text-sm text-muted-foreground md:w-72"
            >
              <Search className="size-4" aria-hidden="true" />
              <span className="hidden md:inline">Find a workspace page…</span>
              <span className="md:hidden">Search</span>
            </button>
          )}
          <Link
            aria-label="Account and security"
            href={navigation ? "/login" : "/settings/account"}
            className="flex size-10 shrink-0 items-center justify-center rounded-full border bg-[#EDF0DE] text-xs font-bold"
          >
            UR
          </Link>
        </header>
        <main
          id="main-content"
          tabIndex={-1}
          className="workspace-content mx-auto max-w-[1600px] px-4 py-6 sm:px-8 sm:py-8"
        >
          {children}
        </main>
      </div>
      {search && (
        <DemoDialog
          title="Find a workspace page"
          close={() => setSearch(false)}
        >
          <label className="block text-sm font-medium">
            Search navigation
            <input
              autoFocus
              className="mt-2 w-full rounded-lg border p-3"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="mt-4 space-y-1">
            {links
              .filter((l) =>
                l.label.toLowerCase().includes(query.toLowerCase()),
              )
              .map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setSearch(false)}
                  className="flex min-h-11 items-center justify-between rounded-lg px-3 hover:bg-surface-muted"
                >
                  {l.label}
                  <ChevronRight className="size-4" />
                </Link>
              ))}
            {!links.some((l) =>
              l.label.toLowerCase().includes(query.toLowerCase()),
            ) && (
              <p className="py-4 text-sm text-muted-foreground">
                No matching pages. Try Buildings, Units or Staff.
              </p>
            )}
          </div>
        </DemoDialog>
      )}
      {help && (
        <DemoDialog title="Help & Support" close={() => setHelp(false)}>
          <p className="text-sm leading-6">
            {navigation
              ? "For company access or revoked permissions, contact your company administrator. No support message is sent here."
              : "This is the isolated UnitRally demo. Changes reset on refresh. For company access, contact your company administrator. No support message is sent here."}
          </p>
          <Link href="/login" className="mt-5 inline-block text-sm underline">
            Open sign-in
          </Link>
        </DemoDialog>
      )}
    </div>
  );
}
