import { test, expect, type Page } from "@playwright/test";
async function configure(page: Page, start = "2026-11-01") {
  await page.goto("/billing-demo/charges");
  await page
    .getByRole("button", { name: "Configure charge", exact: true })
    .click();
  await page.getByLabel("Charge code", { exact: true }).fill("MAINT-BASE");
  await page
    .getByLabel("Description", { exact: true })
    .fill("Synthetic monthly service");
  await page.getByLabel("Monthly amount (PKR)", { exact: true }).fill("8000");
  await page.getByLabel("Effective from", { exact: true }).fill(start);
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function generate(page: Page) {
  await page
    .getByRole("navigation", { name: "Billing sections" })
    .getByRole("link", { name: "Generate bills", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Preview draft cycle", exact: true })
    .click();
  await page.getByRole("checkbox", { name: "Unit E-101", exact: true }).check();
  await page.getByRole("checkbox", { name: "Unit W-201", exact: true }).check();
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function record(page: Page, reference: string, amount = "4000") {
  await page
    .getByRole("button", { name: "Record payment evidence", exact: true })
    .click();
  await page
    .getByLabel("Synthetic payer label", { exact: true })
    .fill("Synthetic UI Payer");
  await page
    .getByLabel("Unique manual reference", { exact: true })
    .fill(reference);
  await page.getByLabel("Amount (PKR)", { exact: true }).fill(amount);
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function verifyPost(page: Page, reference: string) {
  await page
    .getByRole("navigation", { name: "Billing sections" })
    .getByRole("link", { name: "Payment history", exact: true })
    .click();
  await page.getByLabel("Billing actor").selectOption("verifier");
  const payment = page.locator("article").filter({
    has: page.getByRole("heading", { name: reference, exact: true }),
  });
  await payment
    .getByRole("button", { name: "Verify evidence", exact: true })
    .click();
  await page
    .getByLabel("Verification evidence note", { exact: true })
    .fill("Synthetic independently checked evidence");
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await payment
    .getByRole("button", { name: "Allocate and post", exact: true })
    .click();
  await page
    .getByLabel("Allocation E-101 2026-11", { exact: true })
    .fill("4000");
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await payment
    .getByRole("link", { name: "View receipt", exact: true })
    .click();
}
test("Phase 3 exact partial/final payments, independent review, print and reversal retain history; refresh resets demo", async ({
  page,
}) => {
  await configure(page);
  await generate(page);
  for (const unit of ["E-101", "W-201"]) {
    await page
      .getByRole("link", { name: "Unit " + unit + " · 2026-11", exact: true })
      .click();
    await expect(
      page.getByRole("heading", {
        name: "Unit " + unit + " · 2026-11",
        exact: true,
      }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Issue demo bill", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Confirm demo change", exact: true })
      .click();
    if (unit === "E-101")
      await page
        .getByRole("navigation", { name: "Billing sections" })
        .getByRole("link", { name: "Monthly bills", exact: true })
        .click();
  }
  await page
    .getByRole("navigation", { name: "Billing sections" })
    .getByRole("link", { name: "Monthly bills", exact: true })
    .click();
  await page
    .getByRole("link", { name: "Unit E-101 · 2026-11", exact: true })
    .click();
  await record(page, "SYN-UI-001");
  await expect(
    page.getByText("Total PKR 8,000.00 · Remaining PKR 8,000.00", {
      exact: true,
    }),
  ).toBeVisible();
  await verifyPost(page, "SYN-UI-001");
  await expect(page.getByText(/Current balance PKR 4,000.00/)).toBeVisible();
  await page.evaluate(() => {
    window.print = () => {
      document.documentElement.dataset.demoPrinted = "yes";
    };
  });
  await page
    .getByRole("button", { name: "Print demo receipt", exact: true })
    .click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-demo-printed",
    "yes",
  );
  await page.emulateMedia({ media: "print" });
  await expect(page.getByText(/Current balance PKR 4,000.00/)).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Print demo receipt", exact: true }),
  ).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await page
    .getByRole("link", { name: "Unit E-101 · 2026-11", exact: true })
    .click();
  await page.getByLabel("Billing actor").selectOption("preparer");
  await record(page, "SYN-UI-002");
  await verifyPost(page, "SYN-UI-002");
  await expect(page.getByText(/Current balance PKR 0.00/)).toBeVisible();
  await page
    .getByRole("button", { name: "Reverse posting", exact: true })
    .click();
  await page
    .getByLabel("Reversal reason", { exact: true })
    .fill("Synthetic incorrect allocation review");
  await page
    .getByRole("button", { name: "Confirm demo change", exact: true })
    .click();
  await expect(
    page.getByText("VOID — posting reversed; original retained", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText(/Current balance PKR 4,000.00/)).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({
    path: ".unitrally/phase3-preview-" + test.info().project.name + ".png",
    fullPage: true,
  });
  await expect(
    page.getByText(/Balance after this posting PKR 0.00/),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Receipt unavailable" }),
  ).toBeVisible();
  expect((await page.request.get("/api/billing")).status()).toBe(503);
});
test("Phase 3 preview blocks unsupported proration; property/read-only/revoked views and live API fail closed", async ({
  page,
}) => {
  await configure(page, "2026-11-15");
  await page
    .getByRole("navigation", { name: "Billing sections" })
    .getByRole("link", { name: "Generate bills", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Preview draft cycle", exact: true })
    .click();
  await page.getByRole("checkbox", { name: "Unit E-101", exact: true }).check();
  await expect(page.getByRole("dialog")).toContainText("proration policy");
  await expect(
    page.getByRole("button", { name: "Confirm demo change", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByLabel("Billing actor").selectOption("read-only");
  await expect(
    page.getByRole("button", { name: "Configure charge", exact: true }),
  ).toBeDisabled();
  await page
    .getByLabel("Billing property")
    .selectOption("82000000-0000-4000-8000-000000000003");
  await expect(
    page.getByText("Synthetic monthly service", { exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Billing actor").selectOption("manager");
  await expect(
    page.getByLabel("Billing property").locator("option"),
  ).toHaveCount(1);
  await page.getByLabel("Billing actor").selectOption("revoked");
  await expect(
    page.getByRole("alert").filter({ hasText: "Access denied" }),
  ).toBeVisible();
  await expect(
    page.getByText("Synthetic monthly service", { exact: true }),
  ).toHaveCount(0);
  await page.goto("/secure/billing");
  await expect(
    page.getByRole("heading", { name: "Billing access is not activated" }),
  ).toBeVisible();
  expect(
    (
      await page.request.post("/api/billing", {
        data: { companyId: "forged", amount: "1" },
      })
    ).status(),
  ).toBe(503);
});
