"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
export function LoginForm({ activated = false }: { activated?: boolean }) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activated) return;
    const form = event.currentTarget,
      data = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: data.get("email"),
          password: data.get("password"),
          rememberMe: false,
        }),
      });
      if (!response.ok) throw new Error();
      form.reset();
      router.replace("/secure");
      router.refresh();
    } catch {
      setMessage(
        "Sign-in could not be completed. Check your credentials and verified invitation, or try again later.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block">
        Email
        <input
          className="mt-1 w-full rounded-lg border bg-surface p-3"
          name="email"
          type="email"
          autoComplete="username"
          required
          disabled={!activated || busy}
          placeholder="you@example.com"
        />
      </label>
      <div className="block">
        <div className="flex items-center justify-between">
          <label htmlFor="sign-in-password">Password</label>
          <Link
            className="text-xs text-primary underline"
            href="/reset-password"
          >
            Forgot password?
          </Link>
        </div>
        <span className="relative block">
          <input
            id="sign-in-password"
            className="mt-1 w-full rounded-lg border bg-surface p-3 pr-12"
            name="password"
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            required
            disabled={!activated || busy}
          />
          <button
            type="button"
            aria-label={visible ? "Hide password" : "Show password"}
            onClick={() => setVisible(!visible)}
            className="absolute top-1 right-1 flex size-11 items-center justify-center"
          >
            {visible ? (
              <EyeOff className="size-4" />
            ) : (
              <Eye className="size-4" />
            )}
          </button>
        </span>
      </div>
      <button
        className="min-h-11 w-full rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50"
        disabled={busy || !activated}
      >
        {busy ? "Signing in…" : "Sign in"}
      </button>
      {message && (
        <p role="alert" className="text-danger">
          {message}
        </p>
      )}
    </form>
  );
}
