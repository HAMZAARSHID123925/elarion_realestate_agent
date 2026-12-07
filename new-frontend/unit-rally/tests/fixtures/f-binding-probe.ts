/** Isolated fake environment only; never reads/writes the real workspace receipt. */
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { Client } from "pg";
import { join, resolve, dirname, basename } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { getApprovedDevelopmentApplication } from "../../src/server/development/approved-binding";
import { verifyDevelopmentServiceRole } from "../../src/server/development/temp-authorization";
import {
  deniedCapabilities,
  assertRestrictedRole,
} from "../../src/lib/db/security";
const previous = process.cwd(),
  root = mkdtempSync(join(tmpdir(), "unitrally-binding-fixture-"));
const originalConnect = Client.prototype.connect;
let connections = 0;
Client.prototype.connect = function () {
  connections++;
  throw new Error("Offline fixture must not connect");
};
try {
  process.chdir(root);
  Object.assign(process.env, { NODE_ENV: "test" });
  assert.equal(getApprovedDevelopmentApplication(), null);
  mkdirSync(".unitrally");
  mkdirSync("docs/02-management/security", { recursive: true });
  writeFileSync("fixture-source.txt", "synthetic fixture");
  const digest = (s: string) => createHash("sha256").update(s).digest("hex");
  const manifest = JSON.stringify({
    status: "PROPOSED_NOT_APPROVED",
    revision: 2,
    tempPolicy: "F2_V2_RETAIN_PUBLIC_TEMP",
    parentPackageSha256:
      "22398ad1e8ebd56925779f5cc136c542f11f4e69c3ff8a343d41a02c6e070da8",
    target: {
      project: "damp-sun-42828904",
      branch: "br-solitary-dawn-b400xlnv",
      database: "neondb",
    },
    files: [
      { path: "fixture-source.txt", sha256: digest("synthetic fixture") },
    ],
  });
  writeFileSync(
    "docs/02-management/security/milestone-f2-v2-package.json",
    manifest,
  );
  const until = new Date(Date.now() + 3600000).toISOString();
  const record = {
    status: "APPROVED",
    scope: "F2_V2_LOOPBACK_SYNTHETIC_APPLICATION",
    reference: "ISOLATED OFFLINE TEST ONLY",
    tempPolicy: "F2_V2_RETAIN_PUBLIC_TEMP",
    packageSha256: digest(manifest),
    expiresAt: until,
  };
  writeFileSync(
    ".unitrally/f-application-authorization.json",
    JSON.stringify({ ...record, expiresAt: new Date(0).toISOString() }),
  );
  assert.equal(getApprovedDevelopmentApplication(), null);
  Object.assign(process.env, {
    DATABASE_URL:
      "postgres://unitrally_runtime:synthetic-runtime-only@ep-example-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require",
    DATABASE_URL_AUTH:
      "postgres://unitrally_auth_runtime:synthetic-auth-only@ep-example-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require",
    DATABASE_URL_MAIL:
      "postgres://unitrally_mail_runtime:synthetic-mail-only@ep-example-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require",
    BETTER_AUTH_URL: "https://127.0.0.1:3000",
    BETTER_AUTH_SECRET: "offline-synthetic-auth-".repeat(4),
    UNITRALLY_CONTEXT_KEY_ID: "development-f-v1",
    UNITRALLY_CONTEXT_KEY: "19".repeat(32),
    SECURITY_RATE_LIMIT_KEY: "21".repeat(32),
    UNITRALLY_DEVELOPMENT_UNTIL: until,
    UNITRALLY_DELIVERY_KEYRING: JSON.stringify({
      active: "fixture",
      keys: [
        {
          id: "fixture",
          hex: "31".repeat(32),
          notBefore: new Date(Date.now() - 60000).toISOString(),
          notAfter: new Date(Date.now() + 7200000).toISOString(),
        },
      ],
    }),
  });
  for (const name of [
    "SECURITY_EMAIL_FROM",
    "SECURITY_EMAIL_API_KEY",
    "SECURITY_EMAIL_TRANSPORT",
  ])
    delete process.env[name];
  writeFileSync(
    ".unitrally/f-application-authorization.json",
    JSON.stringify(record),
  );
  assert.ok(
    getApprovedDevelopmentApplication(),
    "Valid isolated fixture receipt constructs lazy infrastructure only",
  );
  const role = {
    ...Object.fromEntries(deniedCapabilities.map((key) => [key, false])),
    current_role: "unitrally_runtime",
    session_role: "unitrally_runtime",
    database_temp: true,
  };
  verifyDevelopmentServiceRole(
    [role],
    "unitrally_runtime",
    assertRestrictedRole,
  );
  writeFileSync(
    ".unitrally/f-application-authorization.json",
    JSON.stringify({ ...record, expiresAt: new Date(0).toISOString() }),
  );
  assert.throws(
    () =>
      verifyDevelopmentServiceRole(
        [role],
        "unitrally_runtime",
        assertRestrictedRole,
      ),
    "Expired receipt cannot reuse cached authorization",
  );
  assert.equal(getApprovedDevelopmentApplication(), null);
  writeFileSync(
    ".unitrally/f-application-authorization.json",
    JSON.stringify({ ...record, scope: "F_LOOPBACK_SYNTHETIC_APPLICATION" }),
  );
  assert.throws(
    () =>
      verifyDevelopmentServiceRole(
        [role],
        "unitrally_runtime",
        assertRestrictedRole,
      ),
    "Legacy receipt cannot approve retained TEMP",
  );
  writeFileSync(
    ".unitrally/f-application-authorization.json",
    JSON.stringify(record),
  );
  writeFileSync("fixture-source.txt", "drift");
  assert.throws(() =>
    verifyDevelopmentServiceRole(
      [role],
      "unitrally_runtime",
      assertRestrictedRole,
    ),
  );
  assert.equal(getApprovedDevelopmentApplication(), null);
  Object.assign(process.env, { NODE_ENV: "production" });
  assert.equal(getApprovedDevelopmentApplication(), null);
  assert.equal(connections, 0);
  console.log("OFFLINE_BINDING_GATES_PASS");
} finally {
  process.chdir(previous);
  Client.prototype.connect = originalConnect;
  const safeRoot = resolve(root);
  if (
    dirname(safeRoot) !== resolve(tmpdir()) ||
    !basename(safeRoot).startsWith("unitrally-binding-fixture-")
  )
    throw new Error("Unsafe fixture cleanup target");
  rmSync(safeRoot, { recursive: true, force: true });
}
