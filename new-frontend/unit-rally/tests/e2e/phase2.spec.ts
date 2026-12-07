import { test, expect } from "@playwright/test";
test("Phase 2 owner profile editing, archive/restore and recorded unit ownership", async ({
  page,
}) => {
  await page.goto("/owners-demo");
  await page.getByRole("button", { name: "Add owner", exact: true }).click();
  await page
    .getByLabel("Full name", { exact: true })
    .fill("Synthetic SQL Review Owner");
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await page
    .getByRole("link", { name: "Synthetic SQL Review Owner", exact: true })
    .click();
  await page.getByRole("button", { name: "Edit person", exact: true }).click();
  await page
    .getByLabel("Full name", { exact: true })
    .fill("Synthetic Review Owner");
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Synthetic Review Owner", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Back to directory", exact: true })
    .click();
  const owner = page.locator("article").filter({
    has: page.getByRole("link", {
      name: "Synthetic Review Owner",
      exact: true,
    }),
  });
  await owner.getByRole("button", { name: "Archive", exact: true }).click();
  await page
    .getByLabel("Reason", { exact: true })
    .fill("Synthetic duplicate review");
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await page.getByLabel("Status", { exact: true }).selectOption("archived");
  await owner.getByRole("button", { name: "Restore", exact: true }).click();
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await page
    .getByRole("link", { name: "Occupancy & history", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Assign recorded owner", exact: true })
    .click();
  await page
    .getByLabel("Unit", { exact: true })
    .selectOption({ label: "W-201" });
  await page
    .getByLabel("Recorded owner", { exact: true })
    .selectOption({ label: "Synthetic Review Owner" });
  await page.getByLabel("Start date", { exact: true }).fill("2026-03-01");
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  const unit = page.locator("article").filter({
    has: page.getByRole("heading", { name: "Unit W-201", exact: true }),
  });
  await expect(unit).toContainText("Synthetic Review Owner");
  await unit.getByRole("link", { name: "Unit W-201", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Unit E-101", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Unit W-201", exact: true }),
  ).toBeVisible();
});
test("Phase 2 synthetic person CRUD, household move-in/out and refresh reset", async ({
  page,
}) => {
  await page.goto("/residents-demo");
  await expect(page.getByRole("note")).toContainText("DEMO ONLY");
  await page.getByRole("button", { name: "Add resident", exact: true }).click();
  await page
    .getByLabel("Full name", { exact: true })
    .fill("Synthetic Noor Ahmed");
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: "Synthetic Noor Ahmed", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Occupancy & history", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Register move-in", exact: true })
    .click();
  await page
    .getByLabel("Unit", { exact: true })
    .selectOption({ label: "W-201" });
  await page
    .getByRole("checkbox", { name: "Synthetic Noor Ahmed", exact: true })
    .check();
  await page
    .getByLabel("Primary contact", { exact: true })
    .selectOption({ label: "Synthetic Noor Ahmed" });
  await page.getByLabel("Start date", { exact: true }).fill("2026-03-01");
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const unit = page.locator("article").filter({
    has: page.getByRole("heading", { name: "Unit W-201", exact: true }),
  });
  await expect(unit).toContainText("Synthetic Noor Ahmed");
  await unit
    .getByRole("button", { name: "Record move-out", exact: true })
    .click();
  await page.getByLabel("End date", { exact: false }).fill("2026-04-01");
  await page.getByLabel("Reason", { exact: true }).fill("Synthetic departure");
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await expect(unit).toContainText("Vacant");
  await expect(
    page.getByText("2026-03-01 → 2026-04-01", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("2026-03-01 → 2026-04-01", { exact: true }),
  ).toHaveCount(0);
});
test("Phase 2 rejects overlapping households and removes revoked data; live route stays disabled", async ({
  page,
}) => {
  await page.goto("/occupancy-demo");
  await page
    .getByRole("button", { name: "Register move-in", exact: true })
    .click();
  await page
    .getByLabel("Unit", { exact: true })
    .selectOption({ label: "E-101" });
  await page
    .getByRole("checkbox", { name: "Synthetic Ayesha Khan", exact: true })
    .check();
  await page
    .getByLabel("Primary contact", { exact: true })
    .selectOption({ label: "Synthetic Ayesha Khan" });
  await page.getByLabel("Start date", { exact: true }).fill("2026-03-01");
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("overlapping household");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByLabel("Demo access fixture").selectOption("manager");
  await expect(
    page.getByLabel("Property context").locator("option"),
  ).toHaveCount(1);
  await page.getByLabel("Demo access fixture").selectOption("revoked");
  await expect(
    page.getByRole("alert").filter({ hasText: "Access denied" }),
  ).toContainText("Access denied");
  await expect(
    page.getByText("Synthetic Ayesha Khan", { exact: true }),
  ).toHaveCount(0);
  await page.goto("/secure/residents");
  await expect(
    page.getByRole("heading", { name: "Resident access is not activated" }),
  ).toBeVisible();
  const result = await page.request.get("/api/occupancy");
  expect(result.status()).toBe(503);
});

test("Phase 2 resident edit/archive/restore confirmations, masked contacts and empty search", async ({
  page,
}) => {
  await page.goto("/residents-demo");
  await page.getByRole("button", { name: "Add resident", exact: true }).click();
  await page
    .getByLabel("Full name", { exact: true })
    .fill("Synthetic Zoya Review");
  await page
    .getByLabel("Email (optional, unverified)", { exact: true })
    .fill("zoya@example.invalid");
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await expect(
    page.getByText("zoya@example.invalid", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("link", { name: "Synthetic Zoya Review", exact: true })
    .click();
  await page.getByRole("button", { name: "Edit person", exact: true }).click();
  await page
    .getByLabel("Full name", { exact: true })
    .fill("Synthetic Zoya Updated");
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Synthetic Zoya Updated", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Back to directory", exact: true })
    .click();
  await page
    .getByLabel("Search people", { exact: true })
    .fill("Synthetic Zoya Updated");
  await page
    .getByRole("button", { name: "Archive", exact: true })
    .filter({ visible: true })
    .click();
  await page
    .getByLabel("Reason", { exact: true })
    .fill("Synthetic review only");
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "No matching people" }),
  ).toBeVisible();
  await page.getByLabel("Status", { exact: true }).selectOption("archived");
  await page
    .getByRole("button", { name: "Restore", exact: true })
    .filter({ visible: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText(
    "Historical relationships remain unchanged",
  );
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Synthetic Zoya Updated", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Restore", exact: true })
    .filter({ visible: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await page.getByLabel("Status", { exact: true }).selectOption("active");
  await expect(
    page.getByRole("link", { name: "Synthetic Zoya Updated", exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Search people", { exact: true })
    .fill("No matching synthetic person");
  await expect(
    page.getByRole("heading", { name: "No matching people" }),
  ).toBeVisible();
});

test("Phase 2 multi-member household and unauthorized property profile stay scoped", async ({
  page,
}) => {
  await page.goto("/occupancy-demo");
  await page
    .getByRole("button", { name: "Register move-in", exact: true })
    .click();
  await page
    .getByLabel("Unit", { exact: true })
    .selectOption({ label: "W-201" });
  for (const name of ["Synthetic Ayesha Khan", "Synthetic Bilal Khan"]) {
    await page.getByRole("checkbox", { name, exact: true }).check();
  }
  await page
    .getByLabel("Primary contact", { exact: true })
    .selectOption({ label: "Synthetic Ayesha Khan" });
  await page.getByLabel("Start date", { exact: true }).fill("2026-03-01");
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  const unit = page.locator("article").filter({
    has: page.getByRole("heading", { name: "Unit W-201", exact: true }),
  });
  await expect(unit).toContainText("Synthetic Ayesha Khan");
  await expect(unit).toContainText("Synthetic Bilal Khan");
  await page.getByLabel("Demo access fixture").selectOption("manager");
  await page
    .getByRole("link", { name: "Residents", exact: true })
    .filter({ visible: true })
    .last()
    .click();
  await page.getByRole("button", { name: "Add resident", exact: true }).click();
  // Simulate scope change while an open form holds person/form state.
  await page.getByLabel("Demo access fixture").evaluate((el) => {
    const select = el as HTMLSelectElement;
    select.value = "revoked";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByText("Synthetic Ayesha Khan", { exact: true }),
  ).toHaveCount(0);
  await page.goto("/residents-demo/82000000-0000-4000-8000-000000000013");
  await expect(
    page.getByText("Synthetic Hamza Ali", { exact: true }),
  ).toHaveCount(0);
});
