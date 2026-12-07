import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { signContext } from "../../src/server/auth/identity-context";
import { resolvePrincipal } from "../../src/server/auth/session-contract";
import { createEncryptedInvitationOutbox } from "../../src/server/staff/invitation-outbox";
import { readDeliveryKeyring } from "../../src/server/activation/keyring";

test("independent WebCrypto API verifies production context MAC and rejects each altered protocol field", async () => {
  const principal = await resolvePrincipal(
    async () => ({
      user: {
        id: "synthetic",
        email: "synthetic@example.invalid",
        emailVerified: true,
      },
      session: {
        id: "synthetic-session",
        userId: "synthetic",
        expiresAt: new Date(Date.now() + 60000),
      },
    }),
    new Headers(),
  );
  const key = Buffer.alloc(32, 37),
    signed = signContext(
      principal,
      {
        companyId: "60000000-0000-4000-8000-000000000001",
        permission: "unit.read",
      },
      { pid: 123, xid: "456" },
      {
        keyId: "synthetic-key",
        key,
        lifetimeSeconds: 30,
        database: "postgres",
      },
    );
  const imported = await webcrypto.subtle.importKey(
    "raw",
    Uint8Array.from(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signature = Uint8Array.from(Buffer.from(signed.mac, "hex"));
  assert.equal(
    await webcrypto.subtle.verify(
      "HMAC",
      imported,
      signature,
      Uint8Array.from(Buffer.from(signed.payload)),
    ),
    true,
  );
  const fields = JSON.parse(signed.payload) as string[];
  assert.equal(fields.length, 12);
  for (let i = 0; i < fields.length; i++) {
    const altered = [...fields];
    altered[i] += "-forged";
    assert.equal(
      await webcrypto.subtle.verify(
        "HMAC",
        imported,
        signature,
        Uint8Array.from(Buffer.from(JSON.stringify(altered))),
      ),
      false,
    );
  }
});

test("WebCrypto independently authenticates production AES-GCM outbox and denies wrong AAD, nonce and tag", async () => {
  const companyId = "60000000-0000-4000-8000-000000000001",
    requestId = "60000000-0000-4000-8000-000000000002",
    key = Buffer.alloc(32, 39),
    capability = "a".repeat(43);
  let captured: unknown[] = [];
  await createEncryptedInvitationOutbox({
    companyId,
    keyId: "synthetic",
    key,
  }).stage(
    {
      query: async (_sql, values) => {
        captured = values!;
        return { rows: [{ staged: true }] };
      },
      release: () => {},
    },
    { requestId, capability },
  );
  const nonce = Uint8Array.from(captured[3] as Buffer),
    encrypted = Uint8Array.from(
      Buffer.concat([captured[4] as Buffer, captured[5] as Buffer]),
    );
  const aad = Uint8Array.from(
    Buffer.from(
      JSON.stringify([
        "unitrally-invitation-outbox-v1",
        companyId,
        requestId,
        "synthetic",
      ]),
    ),
  );
  const imported = await webcrypto.subtle.importKey(
    "raw",
    Uint8Array.from(key),
    "AES-GCM",
    false,
    ["decrypt"],
  );
  const plaintext = await webcrypto.subtle.decrypt(
    { name: "AES-GCM", iv: nonce, additionalData: aad, tagLength: 128 },
    imported,
    encrypted,
  );
  assert.deepEqual(JSON.parse(Buffer.from(plaintext).toString("utf8")), {
    version: 1,
    capability,
  });
  const badNonce = nonce.slice();
  badNonce[0] = badNonce[0]! ^ 1;
  const badCipher = encrypted.slice();
  badCipher[badCipher.length - 1] = badCipher[badCipher.length - 1]! ^ 1;
  await assert.rejects(
    webcrypto.subtle.decrypt(
      { name: "AES-GCM", iv: badNonce, additionalData: aad, tagLength: 128 },
      imported,
      encrypted,
    ),
  );
  await assert.rejects(
    webcrypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: nonce,
        additionalData: Uint8Array.from(Buffer.from("wrong-scope")),
        tagLength: 128,
      },
      imported,
      encrypted,
    ),
  );
  await assert.rejects(
    webcrypto.subtle.decrypt(
      { name: "AES-GCM", iv: nonce, additionalData: aad, tagLength: 128 },
      imported,
      badCipher,
    ),
  );
});

test("cached delivery keyring cannot issue active key material after expiry or clock rollback", async (t) => {
  const base = Date.now();
  let clock = base;
  t.mock.method(Date, "now", () => clock);
  const ring = readDeliveryKeyring(
    {
      active: "synthetic",
      keys: [
        {
          id: "synthetic",
          hex: "29".repeat(32),
          notBefore: new Date(base - 1000).toISOString(),
          notAfter: new Date(base + 1000).toISOString(),
        },
      ],
    },
    [],
  );
  assert.equal(ring.activeKey().length, 32);
  clock = base + 1000;
  assert.throws(() => ring.activeKey(), /validity/);
  assert.equal(await ring.lookup("synthetic"), null);
  clock = base - 2000;
  assert.throws(() => ring.activeKey(), /validity/);
});

test("frozen SQL MAC comparator traverses every byte without early mismatch return; timing assurance remains separate", () => {
  const sql = readFileSync(
    new URL(
      "../../docs/02-management/security/milestone2-security-candidate.sql",
      import.meta.url,
    ),
    "utf8",
  );
  const loop = sql.match(/FOR i IN 0\.\.31 LOOP([\s\S]*?)END LOOP;/)?.[1];
  assert.ok(loop);
  assert.match(loop, /get_byte\(expected,i\).*get_byte\(actual,i\)/);
  assert.doesNotMatch(loop, /RETURN|EXIT/i);
  // Source structure and API interoperability are not constant-time certification
  // or an independent human cryptographic audit (both APIs may share OpenSSL).
});
