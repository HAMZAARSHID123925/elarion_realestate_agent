import { test, expect } from "@playwright/test";
test("route parameters never activate live services or fall back to synthetic records", async ({
  page,
}) => {
  const company = "20000000-0000-4000-8000-000000000001";
  for (const route of [
    `/secure/buildings?companyId=${company}&kind=unit&propertyId=${company}`,
    `/secure/team?companyId=${company}&delegated=true&propertyId=${company}`,
    `/secure/dashboard?companyId=${company}&view=executive`,
  ]) {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      /not activated|activation pending/,
    );
    await expect(
      page.getByRole("navigation", { name: "Main navigation" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Add building|Invite staff/ }),
    ).toHaveCount(0);
  }
});
test("persistent building workspace fails closed and keeps the responsive demo separate", async ({
  page,
}) => {
  await page.goto(
    "/secure/buildings?companyId=20000000-0000-4000-8000-000000000001",
  );
  await expect(
    page.getByRole("heading", {
      name: "Persistent building access is not activated",
    }),
  ).toBeVisible();
  await expect(
    page.getByText("No customer records have been loaded.", { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Add building" })).toHaveCount(
    0,
  );
  await page
    .getByRole("link", { name: "Open the separate demo workspace" })
    .click();
  await expect(page).toHaveURL(/\/buildings$/);
  await expect(
    page.getByRole("heading", { name: "Buildings", exact: true }),
  ).toBeVisible();
});

test("integrated repository forms: create blockless floor/unit, conflict feedback, archive and restore (demo only)", async ({
  page,
}) => {
  await page.goto("/building-integration-demo");
  await expect(page.getByRole("note")).toContainText("DEMO ONLY");
  await page
    .getByLabel("Permitted building")
    .selectOption({ label: "Canal View Residences" });
  await page
    .getByRole("combobox", { name: "Records", exact: true })
    .selectOption("floor");
  await page.getByRole("button", { name: "Add floor", exact: true }).click();
  await page.getByLabel("Name / label (required)").fill("Synthetic ground");
  await page
    .getByRole("button", { name: "Review change", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm change", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Synthetic ground", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Records", exact: true })
    .selectOption("unit");
  await page.getByRole("button", { name: "Add unit", exact: true }).click();
  await page.getByLabel("Unit number (required)").fill("S-001");
  await page
    .getByLabel("Floor (required)")
    .selectOption({ label: "Synthetic ground" });
  await page
    .getByRole("button", { name: "Review change", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm change", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "S-001", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Add unit", exact: true }).click();
  await page.getByLabel("Unit number (required)").fill("s-001");
  await page
    .getByLabel("Floor (required)")
    .selectOption({ label: "Synthetic ground" });
  await page
    .getByRole("button", { name: "Review change", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm change", exact: true })
    .click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "identifier already exists",
  );
  await page.getByRole("button", { name: "Close", exact: true }).click();
  const card = page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: "S-001", exact: true }) });
  await card.getByRole("button", { name: "Archive", exact: true }).click();
  await page
    .getByLabel("Archive reason (required)")
    .fill("Synthetic fixture retirement");
  await page
    .getByRole("button", { name: "Review change", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm change", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("archived");
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Restore", exact: true }).click();
  await page
    .getByRole("button", { name: "Review change", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm change", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("active");
  await expect(card).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "S-001", exact: true }),
  ).toHaveCount(0);
});
