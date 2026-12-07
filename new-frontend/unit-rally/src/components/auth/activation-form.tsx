"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
export function ActivationForm({ active }: { active: boolean }) {
  const initialFragment = useRef<URLSearchParams | null>(null);
  const [capability, setCapability] = useState(""),
    [challenge, setChallenge] = useState(""),
    [companyId, setCompanyId] = useState(""),
    [kind, setKind] = useState("invitation"),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  useEffect(() => {
    const fragment =
      initialFragment.current ??
      new URLSearchParams(window.location.hash.slice(1));
    initialFragment.current = fragment;
    // No tokens in storage, navigation links, query strings or analytics.
    window.history.replaceState(null, "", window.location.pathname);
    let mounted = true;
    // Synchronize the client-only external URL after hydration. Keep the captured
    // fragment across Strict Mode effect replay; never restore it to the URL.
    queueMicrotask(() => {
      if (!mounted) return;
      setCapability(fragment.get("capability") ?? "");
      setChallenge(fragment.get("challenge") ?? "");
      setCompanyId(fragment.get("companyId") ?? "");
      setKind(
        fragment.get("kind") === "provisioning" ? "provisioning" : "invitation",
      );
    });
    return () => {
      mounted = false;
    };
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!active) return;
    const form = event.currentTarget,
      data = new FormData(form),
      action = String(data.get("action"));
    setBusy(true);
    setMessage("");
    try {
      const body =
        action === "request"
          ? { capability }
          : action === "enroll"
            ? {
                capability,
                challenge,
                name: data.get("name"),
                password: data.get("password"),
              }
            : {
                capability,
                companyId: data.get("companyId"),
                kind: data.get("kind"),
              };
      const response = await fetch("/api/onboarding/" + action, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = (await response.json()) as { message?: string };
      setMessage(result.message ?? "Activation could not be confirmed.");
      if (action === "enroll") {
        form.reset();
        if (response.ok) setChallenge("");
      }
    } catch {
      setMessage(
        "Activation could not be confirmed. Contact your administrator before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (!active)
    return (
      <p role="status">
        Invitation and company activation are awaiting security approval. No
        account or company is created from this page.
      </p>
    );
  const control = "mt-1 w-full rounded-lg border bg-surface p-3";
  return (
    <div className="space-y-6">
      <p>
        Only the recorded recipient can activate access. Company creation
        requires a previously approved operator request.
      </p>
      <label className="block">
        Invitation capability
        <input
          className={control}
          value={capability}
          onChange={(e) => setCapability(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <form onSubmit={submit} className="space-y-3">
        <input type="hidden" name="action" value="request" />
        <button
          disabled={busy || !capability}
          className="rounded-lg border px-4 py-2"
        >
          Send ownership verification
        </button>
      </form>
      {challenge && (
        <form onSubmit={submit} className="space-y-3">
          <h2 className="font-semibold">Activate your invited identity</h2>
          <input type="hidden" name="action" value="enroll" />
          <label className="block">
            Name
            <input
              name="name"
              required
              maxLength={200}
              className={control}
              autoComplete="name"
            />
          </label>
          <label className="block">
            Password
            <input
              type="password"
              name="password"
              required
              minLength={15}
              maxLength={128}
              className={control}
              autoComplete="new-password"
            />
          </label>
          <button
            disabled={busy}
            className="rounded-lg bg-primary px-4 py-2 text-primary-foreground"
          >
            Activate identity
          </button>
        </form>
      )}
      <p>
        <Link className="text-primary underline" href="/login">
          Sign in
        </Link>{" "}
        or{" "}
        <Link className="text-primary underline" href="/reset-password">
          recover an existing account
        </Link>
        , then confirm the original invitation below. Keep the original
        capability privately; it is not stored after refresh.
      </p>
      <form onSubmit={submit} className="space-y-3">
        <input type="hidden" name="action" value="accept" />
        <label className="block">
          Company reference
          <input
            name="companyId"
            value={companyId}
            onChange={(event) => setCompanyId(event.target.value)}
            required
            className={control}
            autoComplete="off"
          />
        </label>
        <label className="block">
          Invitation type
          <select
            name="kind"
            className={control}
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="invitation">Company invitation</option>
            <option value="provisioning">
              Operator-approved first admin or recovery
            </option>
          </select>
        </label>
        <button
          disabled={busy || !capability}
          className="rounded-lg bg-primary px-4 py-2 text-primary-foreground"
        >
          Confirm company access
        </button>
      </form>
      {message && (
        <p role="status" aria-live="polite">
          {message}
        </p>
      )}
    </div>
  );
}
