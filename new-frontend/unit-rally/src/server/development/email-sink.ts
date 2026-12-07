import { z } from "zod";
import type { SecurityEmail } from "../auth/auth-factory";

const messageSchema = z
  .object({
    kind: z.enum(["invitation", "verification", "password-reset"]),
    recipient: z.email().max(254),
    url: z.string().max(4096),
  })
  .strict();

/** Explicitly injected local synthetic utility, never a provider fallback or route.
 * No filesystem, SMTP, fetch, logs, external recipients or production operation.
 * Reading consumes the message; capabilities expire in memory and on process exit. */
export function createSyntheticEmailSink(input: {
  purpose: "isolated-synthetic-development";
  origin: string;
  now?: () => number;
}) {
  let origin: URL;
  try {
    origin = new URL(input.origin);
  } catch {
    throw new Error("Invalid synthetic email origin");
  }
  if (
    process.env.NODE_ENV === "production" ||
    input.purpose !== "isolated-synthetic-development" ||
    origin.protocol !== "https:" ||
    origin.origin !== input.origin ||
    (!["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) &&
      !origin.hostname.endsWith(".example.invalid"))
  )
    throw new Error(
      "Synthetic email sink requires explicit non-production local configuration",
    );
  const now = input.now ?? Date.now;
  const messages: { message: SecurityEmail; expiresAt: number }[] = [];
  const expire = () => {
    const time = now();
    for (let n = messages.length - 1; n >= 0; n--)
      if (messages[n]!.expiresAt <= time) messages.splice(n, 1);
  };
  return {
    mode: "SYNTHETIC_LOCAL_ONLY" as const,
    async deliver(value: SecurityEmail) {
      if (process.env.NODE_ENV === "production")
        throw new Error("Synthetic email sink disabled in production");
      let message: SecurityEmail, url: URL;
      try {
        message = messageSchema.parse(value);
        url = new URL(message.url);
      } catch {
        throw new Error("Synthetic email recipient or link rejected");
      }
      if (
        !message.recipient.toLowerCase().endsWith("@example.invalid") ||
        url.origin !== origin.origin ||
        url.username ||
        url.password ||
        !["/activate", "/reset-password", "/api/auth/verify-email"].includes(
          url.pathname,
        )
      )
        throw new Error("Synthetic email recipient or link rejected");
      expire();
      if (messages.length >= 100)
        throw new Error(
          "Synthetic inbox full; consume or clear local messages",
        );
      messages.push({
        message: { ...message, recipient: message.recipient.toLowerCase() },
        expiresAt: now() + 15 * 60 * 1000,
      });
    },
    take(recipient: string, kind: SecurityEmail["kind"]): SecurityEmail | null {
      if (process.env.NODE_ENV === "production")
        throw new Error("Synthetic email sink disabled in production");
      expire();
      const n = messages.findIndex(
        (row) =>
          row.message.recipient === recipient.toLowerCase() &&
          row.message.kind === kind,
      );
      return n < 0 ? null : { ...messages.splice(n, 1)[0]!.message };
    },
    clear() {
      messages.length = 0;
    },
  };
}
