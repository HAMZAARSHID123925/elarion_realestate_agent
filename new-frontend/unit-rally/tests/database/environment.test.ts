import assert from "node:assert/strict";
import test from "node:test";

import {
  readDatabaseUrl,
  readConnectionOptions,
  readRuntimeConnectionOptions,
} from "../../src/lib/db/environment";
import { checkServerIdentity, type PeerCertificate } from "node:tls";

// Synthetic parser inputs only, never used for connections.
const direct =
  "postgresql://test:synthetic@ep-test.example.neon.tech/test?sslmode=verify-full";
const pooled = direct.replace("ep-test.", "ep-test-pooler.");

test("accepts separate pooled application and direct migration URLs", () => {
  assert.equal(
    readDatabaseUrl({ DATABASE_URL: pooled }, "application"),
    pooled,
  );
  assert.equal(
    readDatabaseUrl({ DATABASE_URL_DIRECT: direct }, "migration"),
    direct,
  );
});

test("rejects missing, malformed, non-Neon, weak TLS and swapped connections", () => {
  for (const value of [
    undefined,
    "   ",
    "secret-invalid",
    direct,
    pooled.replace("verify-full", "disable"),
    pooled.replace("neon.tech", "example.test"),
    `${pooled}&sslcert=private`,
    `${pooled}&sslmode=disable`,
    pooled.replace(":synthetic", ""),
    pooled.replace("synthetic", "%ZZ"),
    `${pooled}&channel_binding=disable`,
    `${pooled}&channel_binding=require&channel_binding=prefer`,
    `${pooled}&uselibpqcompat=true`,
    `${pooled}&sslmode=no-verify`,
    pooled.replace("verify-full", "verify-ca"),
    pooled.replace("verify-full", "prefer"),
  ]) {
    assert.throws(() =>
      readDatabaseUrl({ DATABASE_URL: value }, "application"),
    );
  }
  assert.throws(() =>
    readDatabaseUrl({ DATABASE_URL_DIRECT: pooled }, "migration"),
  );
});

test("Neon URL options are supported without delegating TLS to a URL parser", () => {
  for (const mode of ["require", "verify-full"]) {
    for (const binding of ["require", "prefer"]) {
      const value = `${pooled.replace("verify-full", mode)}&channel_binding=${binding}`;
      const options = readConnectionOptions(
        { DATABASE_URL: value },
        "application",
      );
      assert.equal(options.ssl.rejectUnauthorized, true);
      assert.equal(options.ssl.servername, options.host);
      assert.equal(options.enableChannelBinding, true);
      assert.equal(options.channelBindingRequired, binding === "require");
      assert.equal("connectionString" in options, false);
      assert.equal("checkServerIdentity" in options.ssl, false);
      assert.ok(
        checkServerIdentity(options.host, {
          subjectaltname: "DNS:wrong.example.test",
        } as PeerCertificate),
      );
    }
  }
  assert.doesNotThrow(() =>
    readDatabaseUrl(
      {
        DATABASE_URL_DIRECT:
          direct.replace("postgresql:", "postgres:") +
          "&channel_binding=require",
      },
      "migration",
    ),
  );
});

test("runtime cannot use an admin URL or fall back to the direct URL", () => {
  assert.throws(
    () => readRuntimeConnectionOptions({ DATABASE_URL: pooled }),
    /dedicated unitrally_runtime/,
  );
  assert.throws(
    () => readRuntimeConnectionOptions({ DATABASE_URL_DIRECT: direct }),
    /Missing DATABASE_URL/,
  );
  const runtime = pooled.replace("//test:", "//unitrally_runtime:");
  assert.equal(
    readRuntimeConnectionOptions({ DATABASE_URL: runtime }).user,
    "unitrally_runtime",
  );
});

test("configuration errors never echo supplied credentials", () => {
  assert.throws(
    () =>
      readDatabaseUrl({ DATABASE_URL: "credential-material" }, "application"),
    (error: unknown) =>
      error instanceof Error && !error.message.includes("credential-material"),
  );
});
