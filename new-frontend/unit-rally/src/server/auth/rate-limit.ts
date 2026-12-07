import { createHmac } from "node:crypto";
/** Trusted proxy resolution is injected by deployment composition. Forwarded
 * headers alone are NEVER proof of client address. Missing evidence fails closed. */
export function createDurableRateLimiter(input: {
  key: Buffer;
  clientAddress(request: Request): Promise<string | null>;
  take(bucket: string, action: string): Promise<boolean>;
}) {
  if (input.key.length !== 32)
    throw new Error("Dedicated rate-limit key required");
  return async (request: Request, action: string) => {
    try {
      const address = await input.clientAddress(request);
      if (!address || address.length > 128) return false;
      const bucket = createHmac("sha256", input.key)
        .update("unitrally:rate:v1\0")
        .update(address)
        .digest("hex");
      return (await input.take(bucket, action)) === true;
    } catch {
      return false;
    }
  };
}
