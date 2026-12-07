import Link from "next/link";
import type { ReactNode } from "react";
import { Building2, ShieldCheck } from "lucide-react";
export function AuthFrame({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b bg-[#F0F1E5] px-5 py-3 text-center text-[11px] text-muted-foreground">
        UnitRally · Private company workspace · Invitation-only access
      </header>
      <main className="mx-auto flex w-full max-w-[500px] flex-1 flex-col justify-center px-5 py-12">
        <Link
          href="/dashboard"
          className="mb-8 flex items-center justify-center gap-3"
        >
          <span className="flex size-11 items-center justify-center rounded-xl bg-[#22291E] text-[#D6F54A]">
            <Building2 className="size-6" />
          </span>
          <span>
            <span className="block text-xl font-semibold tracking-tight">
              UnitRally
            </span>
            <span className="text-[10px] tracking-[.12em] text-muted-foreground uppercase">
              Residential operations
            </span>
          </span>
        </Link>
        <section className="rounded-2xl border bg-surface p-6 shadow-sm sm:p-8">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 mb-6 text-sm leading-6 text-muted-foreground">
            {description}
          </p>
          {children}
        </section>
        <p className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="size-4" />
          No public registration. Contact your company administrator.
        </p>
      </main>
      <footer className="px-5 pb-6 text-center text-xs text-muted-foreground">
        UnitRally by Elarion · Occupied-building management
      </footer>
    </div>
  );
}
