import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getAuthTables } from "better-auth/db";
import { getTableColumns } from "drizzle-orm";
import {
  preparedAuthOptions,
  preparedAuthSchema,
} from "../../src/server/auth/prepared-options";

test("pinned Better Auth core fields match explicit private Drizzle adapter mapping offline", () => {
  const sdk = getAuthTables(preparedAuthOptions);
  assert.deepEqual(Object.keys(sdk).sort(), [
    "account",
    "session",
    "user",
    "verification",
  ]);
  for (const name of Object.keys(
    preparedAuthSchema,
  ) as (keyof typeof preparedAuthSchema)[]) {
    const columns = getTableColumns(preparedAuthSchema[name]);
    assert.ok("id" in columns && columns.id?.primary);
    for (const [field, definition] of Object.entries(sdk[name]!.fields)) {
      assert.ok(field in columns, name + "." + field + " missing");
      if (definition.required === true)
        assert.equal(
          columns[field as keyof typeof columns]?.notNull,
          true,
          name + "." + field + " nullability",
        );
    }
  }
  for (const pkg of ["better-auth", "@better-auth/drizzle-adapter"]) {
    const json = JSON.parse(
      readFileSync(
        new URL("../../node_modules/" + pkg + "/package.json", import.meta.url),
        "utf8",
      ),
    );
    assert.equal(
      json.version,
      "1.7.14",
      "Review schema and session/signup contract on upgrades",
    );
  }
  assert.equal(preparedAuthOptions.emailAndPassword.enabled, false);
  assert.equal(preparedAuthOptions.emailAndPassword.disableSignUp, true);
  assert.equal(
    preparedAuthOptions.emailAndPassword.requireEmailVerification,
    true,
  );
  assert.equal(preparedAuthOptions.account.accountLinking.enabled, false);
  assert.equal(preparedAuthOptions.session.cookieCache.enabled, false);
  assert.deepEqual(preparedAuthOptions.socialProviders, {});
  assert.deepEqual(preparedAuthOptions.disabledPaths, ["/sign-up/email"]);
});
