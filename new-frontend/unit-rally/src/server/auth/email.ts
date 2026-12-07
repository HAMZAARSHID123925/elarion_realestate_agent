import type { SecurityEmail } from "./auth-factory";
/** Transport injection only. No SMTP/API implementation or live sender selected. */
export function restrictedEmailDelivery(
  origin: string,
  send: (message: SecurityEmail) => Promise<void>,
) {
  return async (message: SecurityEmail) => {
    const url = new URL(message.url);
    if (
      url.origin !== origin ||
      url.username ||
      url.password ||
      url.protocol !== "https:"
    )
      throw new Error("Untrusted security email URL");
    // No messages, URLs, challenges or recipient addresses are logged here.
    await send(message);
  };
}
