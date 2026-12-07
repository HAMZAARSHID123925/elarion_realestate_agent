import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6">
      <p className="text-sm font-semibold text-primary">UnitRally · 404</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">
        Page not found
      </h1>
      <p className="mt-4 leading-7 text-muted-foreground">
        This page is not available. You can return to the workspace overview.
      </p>
      <Link
        className="mt-6 w-fit rounded-md py-3 font-semibold text-primary underline underline-offset-4"
        href="/dashboard"
      >
        Return to overview
      </Link>
    </main>
  );
}
