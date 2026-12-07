import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import type { TLSSocket } from "node:tls";
import { z } from "zod";
import { readRuntimeConnectionOptions } from "../../src/lib/db/environment";
import {
  assertTransport,
  assertRestrictedRole,
  runtimeRoleCheck,
} from "../../src/lib/db/security";
import { verifyDevelopmentServiceRole } from "../../src/server/development/temp-authorization";
import { assertDevelopmentDatabaseTarget } from "../../src/server/development/database-target";

test("real Neon login and hierarchy survive refresh; demo fallback is forbidden", async ({
  page,
}, info) => {
  const f = z
    .object({
      admin: z.object({
        email: z.email().endsWith("@example.invalid"),
        password: z.string().min(16),
      }),
      companyId: z.uuid(),
    })
    .passthrough()
    .parse(
      JSON.parse(readFileSync(".unitrally/f-acceptance-private.json", "utf8")),
    );
  // Prove actual native Neon transport and role before allowing browser mutations.
  const o = readRuntimeConnectionOptions(process.env),
    c = new Client({
      ...o,
      options: "-c default_transaction_read_only=on",
      connectionTimeoutMillis: 15000,
    });
  let selected: string | undefined;
  const ch = c.connection as typeof c.connection & {
    sendSASLInitialResponseMessage(m: string, r: string): void;
  };
  const send = ch.sendSASLInitialResponseMessage.bind(ch);
  ch.sendSASLInitialResponseMessage = (m, r) => {
    selected = m;
    return send(m, r);
  };
  try {
    await c.connect();
    assertTransport(
      (c.connection.stream as TLSSocket).authorized === true,
      o.channelBindingRequired,
      selected,
    );
    await assertDevelopmentDatabaseTarget(c);
    verifyDevelopmentServiceRole(
      (await c.query(runtimeRoleCheck)).rows,
      "unitrally_runtime",
      assertRestrictedRole,
    );
  } finally {
    await c.end();
  }
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(f.admin.email);
  await page
    .getByLabel("Password", { exact: true })
    .evaluate((element, value) => {
      if (!(element instanceof HTMLInputElement))
        throw new Error("Password input required");
      element.value = value;
    }, f.admin.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/secure$/);
  await page.goto("/secure/buildings?companyId=" + f.companyId);
  await expect(
    page.getByText(
      "Persistent workspace · demo records are kept in a separate workspace.",
      { exact: true },
    ),
  ).toBeVisible();
  const label =
    "SYNTHETIC F2 " + info.project.name + " " + randomUUID().slice(0, 8);
  await page.getByRole("button", { name: "Add building", exact: true }).click();
  await page.getByLabel("Name / label (required)").fill(label);
  async function confirm() {
    await page
      .getByRole("button", { name: "Review change", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Confirm change", exact: true })
      .click();
  }
  await confirm();
  await expect(
    page.getByRole("heading", { name: label, exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: label, exact: true }),
  ).toBeVisible();
  await page.getByLabel("Permitted building").selectOption({ label });
  await page
    .getByRole("combobox", { name: "Records", exact: true })
    .selectOption("floor");
  await page.getByRole("button", { name: "Add floor", exact: true }).click();
  await page.getByLabel("Name / label (required)").fill("Synthetic floor");
  await confirm();
  await expect(
    page.getByRole("heading", { name: "Synthetic floor", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Records", exact: true })
    .selectOption("unit");
  await page.getByRole("button", { name: "Add unit", exact: true }).click();
  await page.getByLabel("Unit number (required)").fill("F2-001");
  await page
    .getByLabel("Floor (required)")
    .selectOption({ label: "Synthetic floor" });
  await confirm();
  await expect(
    page.getByRole("heading", { name: "F2-001", exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByLabel("Permitted building").selectOption({ label });
  await page
    .getByRole("combobox", { name: "Records", exact: true })
    .selectOption("unit");
  await expect(
    page.getByRole("heading", { name: "F2-001", exact: true }),
  ).toBeVisible();
});
