import test from "node:test";
import assert from "node:assert/strict";
import { createEncryptedInvitationOutbox } from "../../src/server/staff/invitation-outbox";
import {
  deliverEncryptedInvitation,
  type EncryptedInvitation,
  type InvitationDeliveryDependencies,
} from "../../src/server/staff/invitation-delivery";
import { invitationCapability } from "../../src/server/auth/invitations";

async function fixture() {
  const companyId = "60000000-0000-4000-8000-000000000001",
    requestId = "60000000-0000-4000-8000-000000000002";
  const key = Buffer.alloc(32, 19),
    capability = invitationCapability();
  let record!: EncryptedInvitation;
  await createEncryptedInvitationOutbox({
    companyId,
    keyId: "old-key",
    key,
  }).stage(
    {
      query: async (_sql, values) => {
        record = {
          companyId: values![0] as string,
          requestId: values![1] as string,
          keyId: values![2] as string,
          nonce: values![3] as Buffer,
          ciphertext: values![4] as Buffer,
          tag: values![5] as Buffer,
        };
        return { rows: [{ staged: true }] };
      },
      release: () => {},
    },
    { requestId, capability: capability.token },
  );
  let sent = 0;
  const dependencies: InvitationDeliveryDependencies = {
    origin: "https://unitrally.example.invalid",
    key: async (id) => (id === "old-key" ? key : null),
    currentIntent: async (c, r) => ({
      companyId: c,
      requestId: r,
      allowed: true,
      recipient: "recipient@example.invalid",
      capabilityDigest: capability.digest,
      expiresAt: new Date(Date.now() + 60000),
    }),
    send: async (message, id) => {
      sent++;
      assert.equal(message.recipient, "recipient@example.invalid");
      const url = new URL(message.url);
      assert.equal(url.search, "");
      assert.equal(
        new URLSearchParams(url.hash.slice(1)).get("capability"),
        capability.token,
      );
      assert.equal(id, `unitrally-invitation:${companyId}:${requestId}`);
    },
  };
  return { record, dependencies, sent: () => sent, key, capability };
}

test("delivery decrypts staged GCM envelope with retained key, binds original recipient and uses stable provider idempotency", async () => {
  const f = await fixture();
  assert.equal(
    (await deliverEncryptedInvitation(f.record, f.dependencies)).status,
    "SENT",
  );
  assert.equal(f.sent(), 1);
  assert.deepEqual(f.key, Buffer.alloc(32, 19)); // does not wipe shared key custody
});

test("delivery denies tampering, wrong scope/key/digest, expiry and revoked authority without sending", async () => {
  for (const defect of [
    "tag",
    "company",
    "key",
    "digest",
    "expired",
    "revoked",
  ] as const) {
    const f = await fixture();
    if (defect === "tag") f.record.tag = Buffer.alloc(16);
    if (defect === "company")
      f.record.companyId = "60000000-0000-4000-8000-000000000003";
    if (defect === "key") f.dependencies.key = async () => null;
    const original = f.dependencies.currentIntent;
    f.dependencies.currentIntent = async (c, r) => {
      const intent = (await original(c, r))!;
      if (defect === "digest") intent.capabilityDigest = "0".repeat(64);
      if (defect === "expired") intent.expiresAt = new Date(0);
      if (defect === "revoked") intent.allowed = false;
      return intent;
    };
    if (defect === "revoked")
      assert.equal(
        (await deliverEncryptedInvitation(f.record, f.dependencies)).status,
        "SUPPRESSED",
      );
    else
      await assert.rejects(
        deliverEncryptedInvitation(f.record, f.dependencies),
        /No message sent/,
      );
    assert.equal(f.sent(), 0);
  }
});

test("provider errors never expose token/recipient and never automatically retry or claim delivery rollback", async () => {
  const f = await fixture();
  let attempts = 0;
  f.dependencies.send = async () => {
    attempts++;
    throw new Error(f.capability.token + "recipient@example.invalid");
  };
  await assert.rejects(
    deliverEncryptedInvitation(f.record, f.dependencies),
    (error) => {
      assert.equal(
        (error as Error).message,
        "Invitation delivery outcome unknown. Reconcile provider evidence before retrying.",
      );
      return true;
    },
  );
  assert.equal(attempts, 1);
});
