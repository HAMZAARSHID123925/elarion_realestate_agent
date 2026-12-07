import { test, expect } from "@playwright/test";

test("real block and floor forms support demo edits and unit moves", async ({
  page,
}) => {
  await page.goto("/buildings/canal/blocks");
  await page.getByRole("button", { name: "Add demo block" }).click();
  await page.getByLabel("Block name").fill("North Tower");
  await page.getByRole("button", { name: "Review demo change" }).click();
  await page.getByRole("button", { name: "Confirm demo save" }).click();
  await page
    .getByRole("button", { name: "Edit demo block North Tower" })
    .click();
  await page.getByLabel("Block name").fill("Garden Tower");
  await page.getByRole("button", { name: "Review demo change" }).click();
  await page.getByRole("button", { name: "Confirm demo save" }).click();
  await page
    .getByRole("navigation", { name: "Building sections" })
    .getByRole("link", { name: "Floors", exact: true })
    .click();
  await page.getByRole("button", { name: "Add demo floor" }).click();
  await page.getByLabel("Floor label").fill("1");
  await page
    .getByLabel("Block (optional)")
    .selectOption({ label: "Garden Tower" });
  await page.getByRole("button", { name: "Review demo change" }).click();
  await page.getByRole("button", { name: "Confirm demo save" }).click();
  await page
    .getByRole("button", { name: "Edit demo floor 1", exact: true })
    .click();
  await page.getByLabel("Floor label").fill("Ground");
  await page.getByRole("button", { name: "Review demo change" }).click();
  await page.getByRole("button", { name: "Confirm demo save" }).click();
  await page
    .getByRole("navigation", { name: "Building sections" })
    .getByRole("link", { name: "Units", exact: true })
    .click();
  await page.getByRole("button", { name: "Add demo unit" }).click();
  await page.getByLabel("Unit number").fill("N-01");
  await page.getByRole("button", { name: "Review demo change" }).click();
  await page.getByRole("button", { name: "Confirm demo save" }).click();
  await page.getByRole("button", { name: "Edit demo unit N-01" }).click();
  await page.getByLabel("Unit number").fill("N-02");
  await page.getByRole("button", { name: "Review demo change" }).click();
  await page.getByRole("button", { name: "Confirm demo save" }).click();
  await expect(
    page.getByRole("heading", { name: "N-02", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Floor Ground · Garden Tower", { exact: true }),
  ).toBeVisible();
});

test("demo building creation, edit, blockless floor and unit workflow", async ({
  page,
}) => {
  await page.goto("/buildings");
  await expect(
    page.getByText("Demo only · Synthetic Pakistani buildings."),
  ).toBeVisible();
  await page.getByRole("link", { name: "Add demo building" }).click();
  await page.getByRole("button", { name: "Review demo change" }).click();
  await expect(page.getByText("Enter a label.", { exact: true })).toBeVisible();
  await page.getByLabel("Building name").fill("Demo Lahore Court");
  await page.getByRole("button", { name: "Review demo change" }).click();
  await page.getByRole("button", { name: "Confirm demo save" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Demo Lahore Court",
  );
  await page.getByRole("link", { name: "Edit demo building" }).click();
  await page.getByLabel("Building name").fill("Demo Lahore Garden");
  await page.getByRole("button", { name: "Review demo change" }).click();
  await page.getByRole("button", { name: "Confirm demo save" }).click();
  await page
    .getByRole("navigation", { name: "Building sections" })
    .getByRole("link", { name: "Units", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Add demo unit" }),
  ).toBeDisabled();
  await page.getByRole("link", { name: "Open floors" }).click();
  await page.getByRole("button", { name: "Add demo floor" }).click();
  await page.getByLabel("Floor label").fill("Ground");
  await page.getByRole("button", { name: "Review demo change" }).click();
  await page.getByRole("button", { name: "Confirm demo save" }).click();
  await expect(
    page.getByText("No block · directly in building", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Building sections" })
    .getByRole("link", { name: "Units", exact: true })
    .click();
  await page.getByRole("button", { name: "Add demo unit" }).click();
  await page.getByLabel("Unit number").fill("001");
  await page.getByRole("button", { name: "Review demo change" }).click();
  await page.getByRole("button", { name: "Confirm demo save" }).click();
  await expect(
    page.getByRole("heading", { name: "001", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Demo page not found" }),
  ).toBeVisible();
});

test("normalized duplicates, filtering and reset are explicitly demo-only", async ({
  page,
}) => {
  await page.goto("/buildings/gulmohar/units");
  await page.getByRole("button", { name: "Add demo unit" }).click();
  await page.getByLabel("Unit number").fill(" e-101 ");
  await page.getByLabel("Floor (required)").selectOption("g-west");
  await page.getByRole("button", { name: "Review demo change" }).click();
  await page.getByRole("button", { name: "Confirm demo save" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "already exists in this building",
  );
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByLabel("Search units").fill("does-not-exist");
  await expect(
    page.getByRole("heading", { name: "No matching demo records" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Reset demo data", exact: true })
    .click();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Reset demo data", exact: true })
    .click();
  await page.getByRole("button", { name: "Confirm demo reset" }).click();
  await expect(page).toHaveURL(/\/buildings$/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
