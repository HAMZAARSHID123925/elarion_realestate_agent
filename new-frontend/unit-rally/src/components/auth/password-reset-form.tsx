"use client";
import { useEffect, useState, type FormEvent } from "react";
/** No token in browser storage or application logs. Render only after activation. */
export function PasswordResetForm({
  token,
  disabled = false,
}: {
  token?: string;
  disabled?: boolean;
}) {
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (token) window.history.replaceState(null, "", "/reset-password");
  }, [token]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const submitted = new FormData(event.currentTarget);
    if (
      token &&
      submitted.get("password") !== submitted.get("confirmPassword")
    ) {
      setMessage("Passwords do not match.");
      return;
    }
    setBusy(true);
    setMessage("");
    const form = event.currentTarget,
      data = new FormData(form);
    try {
      const body = token
        ? { token, newPassword: data.get("password") }
        : { email: data.get("email") };
      const r = await fetch(
        `/api/auth/${token ? "reset-password" : "request-password-reset"}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (!r.ok) throw new Error();
      form.reset();
      setMessage(
        token
          ? "Password reset completed. Sign in again."
          : "If an eligible account exists, reset instructions will be sent.",
      );
    } catch {
      setMessage(
        "The request could not be completed. Try again or request a new reset link.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={disabled || busy} className="space-y-4">
        {token ? (
          <>
            <label className="block">
              New password
              <input
                className="mt-1 w-full rounded-lg border p-3"
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={15}
                maxLength={128}
                required
              />
            </label>
            <label className="block">
              Confirm new password
              <input
                className="mt-1 w-full rounded-lg border p-3"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
              />
            </label>
          </>
        ) : (
          <label className="block">
            Email
            <input
              className="mt-1 w-full rounded-lg border p-3"
              name="email"
              type="email"
              autoComplete="email"
              required
            />
          </label>
        )}
        <button
          className="min-h-11 w-full rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50"
          disabled={busy || disabled}
        >
          {busy
            ? "Submitting…"
            : token
              ? "Reset password"
              : "Request password reset"}
        </button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
