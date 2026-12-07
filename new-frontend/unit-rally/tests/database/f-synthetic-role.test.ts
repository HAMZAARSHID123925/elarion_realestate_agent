import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import {
  installNativeFixture,
  fixtureId as id,
} from "../support/native-security-fixture";
import { createSyntheticManagerRole } from "../../scripts/lib/f-synthetic-role";
import { roleProposals } from "../../src/server/auth/role-proposals";

test("narrow synthetic role setup uses six exact permissions, audits once and refuses reuse/non-synthetic companies", async () => {
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  try {
    await installNativeFixture({
      query: async (s, v) => ({
        rows: (await db.query<Record<string, unknown>>(s, v)).rows,
      }),
      exec: (s) =>
        db.exec(
          s.replaceAll(
            "ON DATABASE unitrally_native_test TO",
            "ON DATABASE postgres TO",
          ),
        ),
    });
    await db.query(
      "UPDATE public.companies SET name='SYNTHETIC DEVELOPMENT A' WHERE id=$1",
      [id(1)],
    );
    await db.exec("SET ROLE neondb_owner");
    const c = {
      query: async (s: string, v?: unknown[]) => {
        if (s.startsWith("SELECT current_database()"))
          return {
            rows: [
              {
                database: "neondb",
                project: "damp-sun-42828904",
                branch: "br-solitary-dawn-b400xlnv",
              },
            ],
          };
        if (
          s ===
          "SELECT current_user AS operator,session_user AS session_operator"
        )
          return {
            rows: [
              { operator: "neondb_owner", session_operator: "neondb_owner" },
            ],
          };
        return { rows: (await db.query<Record<string, unknown>>(s, v)).rows };
      },
    };
    const before = (
      await c.query("SELECT count(*)::int n FROM public.audit_events")
    ).rows[0]?.n as number;
    assert.equal(
      (await createSyntheticManagerRole(c, id(1), id(901))).status,
      "COMMITTED",
    );
    assert.deepEqual(
      (
        await c.query(
          "SELECT permission_key FROM public.role_permissions WHERE role_id=$1 ORDER BY 1",
          [id(901)],
        )
      ).rows.map((r) => r.permission_key),
      [...roleProposals.propertyManager.permissions].sort(),
    );
    assert.equal(
      (await c.query("SELECT count(*)::int n FROM public.audit_events")).rows[0]
        ?.n,
      before + 1,
    );
    await assert.rejects(createSyntheticManagerRole(c, id(1), id(901)));
    await assert.rejects(createSyntheticManagerRole(c, id(2), id(902)));
    assert.equal(
      (
        await c.query("SELECT count(*)::int n FROM public.roles WHERE id=$1", [
          id(902),
        ])
      ).rows[0]?.n,
      0,
    );
  } finally {
    await db.close();
  }
});
