import { createHmac, randomBytes } from "node:crypto";
import { assertPrincipal, type Principal } from "./session-contract";
import { isPermissionKey, type PermissionKey } from "./permission-contract";
export type DatabasePurpose =
  | PermissionKey
  | "invitation.accept"
  | "company.provision"
  | "company.provision.prepare"
  | "access.self";
export interface ContextConfiguration {
  keyId: string;
  key: Buffer;
  lifetimeSeconds: number;
  database: string;
}
export function signContext(
  principal: Principal,
  selection: { companyId: string; permission: DatabasePurpose },
  binding: { pid: number; xid: string },
  config: ContextConfiguration,
  now = Math.floor(Date.now() / 1000),
) {
  assertPrincipal(principal);
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      selection.companyId,
    ) ||
    (!isPermissionKey(selection.permission) &&
      ![
        "invitation.accept",
        "company.provision",
        "company.provision.prepare",
        "access.self",
      ].includes(selection.permission)) ||
    !Number.isSafeInteger(binding.pid) ||
    binding.pid <= 0 ||
    !/^\d+$/.test(binding.xid) ||
    !/^[A-Za-z0-9_-]{1,32}$/.test(config.keyId) ||
    config.key.length !== 32 ||
    !config.database ||
    !Number.isSafeInteger(config.lifetimeSeconds) ||
    config.lifetimeSeconds <= 0 ||
    !Number.isSafeInteger(now)
  )
    throw new Error("Invalid identity context configuration");
  const expiry = Math.min(
    now + config.lifetimeSeconds,
    Math.floor(principal.expiresAt / 1000),
  );
  if (expiry <= now) throw new Error("Session expired");
  const payload = JSON.stringify([
    "unitrally-db-v1",
    config.keyId,
    principal.subject,
    principal.sessionId,
    selection.companyId.toLowerCase(),
    selection.permission,
    config.database,
    String(binding.pid),
    binding.xid,
    String(now),
    String(expiry),
    randomBytes(32).toString("hex"),
  ]);
  return {
    payload,
    mac: createHmac("sha256", config.key).update(payload, "utf8").digest("hex"),
  };
}
