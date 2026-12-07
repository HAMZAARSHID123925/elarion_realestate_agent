import type { SecurityEmail } from "../auth/auth-factory";
/** Inactive provider candidate. No SDK, env read, registration or automatic retry.
 * Provider/sender selection and credential provisioning require founder approval. */
export function createResendTransport(
  config: { from: string; apiKey: string; origin: string },
  request: typeof fetch = fetch,
) {
  return async (message: SecurityEmail, idempotencyKey: string) => {
    const url = new URL(message.url);
    if (
      url.protocol !== "https:" ||
      url.origin !== config.origin ||
      url.username ||
      url.password ||
      !/^[^\s@]+@[^\s@]+$/.test(config.from) ||
      /[\r\n]/.test(config.apiKey) ||
      config.apiKey.length < 16 ||
      !/^[A-Za-z0-9:_-]{1,256}$/.test(idempotencyKey)
    )
      throw new Error("Invalid email transport request");
    try {
      const response = await request("https://api.resend.com/emails", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          from: config.from,
          to: [message.recipient],
          subject: "UnitRally secure access",
          text: `Use this UnitRally ${message.kind} link. If you did not expect it, ignore this message.\n\n${message.url}`,
        }),
      });
      if (!response.ok) throw new Error();
      const body = (await response.json()) as { id?: unknown };
      if (typeof body.id !== "string" || !body.id) throw new Error();
    } catch {
      throw new Error(
        "Email submission unconfirmed; reconcile before retrying",
      );
    }
  };
}
