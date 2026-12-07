import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import {
  identifierKey,
  identifierWhitespace,
} from "../../src/lib/validation/identifiers";
import { unitArea } from "../../src/lib/validation/unit-area";
import {
  identifierVectors,
  unsupportedIdentifiers,
} from "./identifier-vectors";

const a = "00000000-0000-4000-8000-000000000001",
  b = "00000000-0000-4000-8000-000000000002",
  p = "00000000-0000-4000-8000-000000000011",
  f = "00000000-0000-4000-8000-000000000021",
  profile = "00000000-0000-4000-8000-000000000031",
  member = "00000000-0000-4000-8000-000000000041",
  role = "00000000-0000-4000-8000-000000000051";
async function fixture() {
  const db = new PGlite({ extensions: { btree_gist } });
  await db.exec("CREATE ROLE unitrally_runtime NOLOGIN; BEGIN");
  for (const name of [
    "0000_p1_foundation_candidate.sql",
    "0001_p1_security_deny_candidate.sql",
  ])
    await db.exec(
      readFileSync(
        new URL("../../db/migrations/" + name, import.meta.url),
        "utf8",
      ),
    );
  await db.exec("COMMIT");
  await db.exec(
    `INSERT INTO companies(id,name) VALUES ('${a}','Synthetic A'),('${b}','Synthetic B'); INSERT INTO properties(id,company_id,name) VALUES ('${p}','${a}','Synthetic'); INSERT INTO floors(id,company_id,property_id,label) VALUES ('${f}','${a}','${p}','Ground'); INSERT INTO unitrally_auth."user"(id,name,email) VALUES ('synthetic','Synthetic','synthetic@example.invalid'); INSERT INTO profiles(id,auth_issuer,auth_subject,display_name) VALUES ('${profile}','synthetic','synthetic','Synthetic'); INSERT INTO company_memberships(id,company_id,user_id,valid_from) VALUES ('${member}','${a}','${profile}',now()); INSERT INTO roles(id,company_id,name) VALUES ('${role}','${a}','Synthetic');`,
  );
  return db;
}
const rejects = (operation: Promise<unknown>, code: string) =>
  assert.rejects(
    operation,
    (error: unknown) =>
      !!error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === code,
  );

test("identifier v1 identical JS/PostgreSQL vectors, whitespace and unsupported characters", async () => {
  const db = await fixture();
  try {
    for (const [input, expected] of [
      ...identifierVectors,
      ...[...identifierWhitespace].map(
        (w) => [w + "A-01" + w, "a-01"] as const,
      ),
    ]) {
      assert.equal(identifierKey(input), expected);
      await db.query("DELETE FROM units");
      const result = await db.query<{ key: string }>(
        "INSERT INTO units(company_id,property_id,floor_id,unit_number) VALUES ($1,$2,$3,$4) RETURNING unit_number_key AS key",
        [a, p, f, input],
      );
      assert.equal(result.rows[0]!.key, expected);
    }
    for (const input of unsupportedIdentifiers) {
      assert.throws(() => identifierKey(input));
      // NUL is rejected by the PostgreSQL text protocol/type before constraints.
      await assert.rejects(
        db.query(
          "INSERT INTO units(company_id,property_id,floor_id,unit_number) VALUES ($1,$2,$3,$4)",
          [a, p, f, input],
        ),
      );
    }
    await db.query("DELETE FROM units");
    const outcomes = await Promise.allSettled(
      [" A-01 ", "\tA-01\u00a0"].map((v) =>
        db.query(
          "INSERT INTO units(company_id,property_id,floor_id,unit_number) VALUES ($1,$2,$3,$4)",
          [a, p, f, v],
        ),
      ),
    );
    assert.equal(outcomes.filter((v) => v.status === "fulfilled").length, 1);
  } finally {
    await db.close();
  }
});

test("audit tenant FK and pre-company provisioning history remain consistent", async () => {
  const db = await fixture();
  const request = "00000000-0000-4000-8000-000000000061";
  const event =
    "INSERT INTO audit_events(company_id,provisioning_request_id,actor_type,actor_id,action,entity_type,entity_id) VALUES ($1,$2,'operator','synthetic','synthetic','synthetic','synthetic')";
  try {
    await db.query(
      "INSERT INTO provisioning_requests(id,operator_ref,recipient_email,dedupe_key) VALUES ($1,'synthetic','synthetic@example.invalid','synthetic')",
      [request],
    );
    await db.query(event, [null, request]);
    await rejects(db.query(event, [a, request]), "23503");
    await db.query(
      "UPDATE provisioning_requests SET company_id=$1 WHERE id=$2",
      [b, request],
    );
    await rejects(db.query(event, [a, request]), "23503");
    await db.query(event, [b, request]);
    await rejects(
      db.query("UPDATE provisioning_requests SET company_id=$1 WHERE id=$2", [
        a,
        request,
      ]),
      "23503",
    );
    await rejects(
      db.query(event, [null, "00000000-0000-4000-8000-000000000099"]),
      "23503",
    );
    await rejects(db.query(event, [null, null]), "23514");
  } finally {
    await db.close();
  }
});

test("grant exclusions preserve adjacent history and reject overlap, duplicates and invalid dates", async () => {
  const db = await fixture();
  const grant = (
    from: string,
    to: string | null,
    property: string | null = null,
    revoked: string | null = null,
    id?: string,
  ) =>
    db.query(
      "INSERT INTO membership_roles(id,company_id,membership_id,role_id,scope_type,property_id,granted_by,valid_from,valid_to,revoked_at) VALUES (coalesce($1::uuid,gen_random_uuid()),$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [
        id ?? null,
        a,
        member,
        role,
        property ? "property" : "company",
        property,
        profile,
        from,
        to,
        revoked,
      ],
    );
  try {
    await grant("2026-01-01Z", "2026-02-01Z");
    await grant("2026-02-01Z", "2026-03-01Z");
    await rejects(grant("2026-01-15Z", "2026-02-15Z"), "23P01");
    await rejects(grant("2026-02-01Z", "2026-02-01Z"), "23514");
    await rejects(grant("infinity", null), "23514");
    await grant("2026-03-01Z", null, null, "2026-04-01Z");
    await grant("2026-04-01Z", null);
    // Property and company scopes are distinct; same property cannot overlap.
    await grant("2026-01-01Z", null, p);
    await rejects(grant("2026-05-01Z", null, p), "23P01");
    await grant("2027-01-01Z", null, p, "2026-12-01Z"); // Cancelled before start: empty interval.
    const id = "00000000-0000-4000-8000-000000000071";
    await grant("2025-01-01Z", "2025-02-01Z", null, null, id);
    await rejects(grant("2025-01-01Z", "2025-02-01Z", null, null, id), "23505");
    const results = await Promise.allSettled(
      [1, 2].map(() => grant("2024-01-01Z", "2024-02-01Z")),
    );
    assert.equal(results.filter((v) => v.status === "fulfilled").length, 1);
  } finally {
    await db.close();
  }
});

test("unit area JS/PostgreSQL reject all non-finite/non-positive/unpaired values", async () => {
  const db = await fixture();
  try {
    for (const area of [NaN, Infinity, -Infinity, 0, -1]) {
      assert.equal(
        unitArea.safeParse({ area, areaUnit: "synthetic" }).success,
        false,
      );
      await rejects(
        db.query(
          "INSERT INTO units(company_id,property_id,floor_id,unit_number,area,area_unit) VALUES ($1,$2,$3,'invalid',$4,'synthetic')",
          [a, p, f, String(area)],
        ),
        "23514",
      );
    }
    for (const [area, areaUnit] of [
      [null, null],
      [1.25, "synthetic"],
    ] as const) {
      assert.equal(unitArea.safeParse({ area, areaUnit }).success, true);
      await db.query(
        "INSERT INTO units(company_id,property_id,floor_id,unit_number,area,area_unit) VALUES ($1,$2,$3,$4,$5,$6)",
        [a, p, f, String(area), area, areaUnit],
      );
    }
    for (const [area, areaUnit] of [
      [null, "synthetic"],
      [1, null],
    ] as const) {
      assert.equal(unitArea.safeParse({ area, areaUnit }).success, false);
      await rejects(
        db.query(
          "INSERT INTO units(company_id,property_id,floor_id,unit_number,area,area_unit) VALUES ($1,$2,$3,'unpaired',$4,$5)",
          [a, p, f, area, areaUnit],
        ),
        "23514",
      );
    }
  } finally {
    await db.close();
  }
});
