import { z } from "zod";
const schema = z
  .object({
    active: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
    keys: z
      .array(
        z
          .object({
            id: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
            hex: z.string().regex(/^[a-fA-F0-9]{64}$/),
            notBefore: z.string().datetime({ offset: true }),
            notAfter: z.string().datetime({ offset: true }),
          })
          .strict(),
      )
      .min(1)
      .max(8),
  })
  .strict();
/** Injectable secret-manager payload; never logs, creates, persists or fetches keys. */
export function readDeliveryKeyring(
  value: unknown,
  forbidden: readonly Buffer[],
  now = Date.now(),
) {
  try {
    const parsed = schema.parse(
      typeof value === "string" ? JSON.parse(value) : value,
    );
    if (
      new Set(parsed.keys.map((k) => k.id)).size !== parsed.keys.length ||
      !Number.isFinite(now)
    )
      throw new Error();
    const keys = parsed.keys.map((k) => ({
      ...k,
      key: Buffer.from(k.hex, "hex"),
      start: Date.parse(k.notBefore),
      end: Date.parse(k.notAfter),
    }));
    if (
      keys.some(
        (k) =>
          k.start >= k.end ||
          k.end <= now ||
          k.key.every((b) => b === 0) ||
          forbidden.some(
            (f) =>
              f.equals(k.key) ||
              (/^[a-fA-F0-9]{64}$/.test(f.toString("utf8")) &&
                Buffer.from(f.toString("utf8"), "hex").equals(k.key)),
          ),
      ) ||
      new Set(keys.map((k) => k.key.toString("hex"))).size !== keys.length
    )
      throw new Error();
    const active = keys.find((k) => k.id === parsed.active);
    if (!active || active.start > now || active.end <= now) throw new Error();
    return {
      activeId: active.id,
      activeKey: () => {
        const at = Date.now();
        if (at < active.start || at >= active.end)
          throw new Error(
            "Active delivery key is outside its validity interval",
          );
        return Buffer.from(active.key);
      },
      lookup: async (id: string) => {
        const k = keys.find((k) => k.id === id),
          at = Date.now();
        return k && k.start <= at && k.end > at ? Buffer.from(k.key) : null;
      },
    };
  } catch {
    throw new Error(
      "Invalid delivery keyring: require unique, valid, separated keys and an active validity interval",
    );
  }
}
