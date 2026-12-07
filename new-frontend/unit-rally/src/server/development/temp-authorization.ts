import { readFileSync, lstatSync } from "node:fs";
import { resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import { deniedCapabilities } from "../../lib/db/security";

export const tempPolicy = "F2_V2_RETAIN_PUBLIC_TEMP" as const;
export const developmentReceipt = z
  .object({
    status: z.literal("APPROVED"),
    scope: z.literal("F2_V2_LOOPBACK_SYNTHETIC_APPLICATION"),
    tempPolicy: z.literal(tempPolicy),
    reference: z.string().min(1),
    packageSha256: z.string().regex(/^[a-f0-9]{64}$/),
    expiresAt: z.iso.datetime(),
  })
  .strict();

/** Private, manifest-bound development approval; never an environment-only switch.
 * Rechecked on EVERY service checkout, not cached with pooled privilege evidence. */
export function readDevelopmentAuthorization() {
  if (process.env.NODE_ENV === "production")
    throw new Error("Development only");
  const root = process.cwd();
  const path = resolve(root, ".unitrally/f-application-authorization.json");
  if (lstatSync(path).isSymbolicLink() || lstatSync(path).size > 4096)
    throw new Error("Unsafe receipt");
  const a = developmentReceipt.parse(JSON.parse(readFileSync(path, "utf8")));
  if (
    Date.parse(a.expiresAt) <= Date.now() ||
    Date.parse(a.expiresAt) > Date.now() + 3600000
  )
    throw new Error("Invalid development lease");
  const bytes = readFileSync(
    resolve(root, "docs/02-management/security/milestone-f2-v2-package.json"),
  );
  if (createHash("sha256").update(bytes).digest("hex") !== a.packageSha256)
    throw new Error("Package mismatch");
  const manifest = z
    .object({
      revision: z.literal(2),
      tempPolicy: z.literal(tempPolicy),
      parentPackageSha256: z.literal(
        "22398ad1e8ebd56925779f5cc136c542f11f4e69c3ff8a343d41a02c6e070da8",
      ),
      status: z.literal("PROPOSED_NOT_APPROVED"),
      target: z
        .object({
          project: z.literal("damp-sun-42828904"),
          branch: z.literal("br-solitary-dawn-b400xlnv"),
          database: z.literal("neondb"),
        })
        .strict(),
      files: z
        .array(
          z
            .object({
              path: z.string(),
              sha256: z.string().regex(/^[a-f0-9]{64}$/),
            })
            .strict(),
        )
        .min(1),
    })
    .strict()
    .parse(JSON.parse(bytes.toString("utf8")));
  for (const f of manifest.files) {
    const p = resolve(/* turbopackIgnore: true */ root, f.path);
    if (
      !p.startsWith(root + sep) ||
      lstatSync(p).isSymbolicLink() ||
      createHash("sha256").update(readFileSync(p)).digest("hex") !== f.sha256
    )
      throw new Error("Source drift");
  }
  return a;
}

export type ServiceRole =
  "unitrally_runtime" | "unitrally_auth_runtime" | "unitrally_mail_runtime";
/** Does not erase TEMP evidence. Every other existing denial remains mandatory. */
export function assertRetainedTempRole(rows: unknown, role: ServiceRole) {
  const r = Array.isArray(rows) && rows.length === 1 ? rows[0] : undefined;
  if (
    !r ||
    typeof r !== "object" ||
    Object.keys(r).length !== deniedCapabilities.length + 2 ||
    r.current_role !== role ||
    r.session_role !== role ||
    deniedCapabilities.some(
      (key) => !Object.hasOwn(r, key) || r[key] !== (key === "database_temp"),
    )
  )
    throw new Error("Restricted retained-TEMP role denied");
}
export function verifyDevelopmentServiceRole(
  rows: unknown,
  role: ServiceRole,
  strict: (rows: unknown) => void,
) {
  const r = Array.isArray(rows) && rows.length === 1 ? rows[0] : undefined;
  if (r?.database_temp !== true) return strict(rows);
  readDevelopmentAuthorization();
  assertRetainedTempRole(rows, role);
}
