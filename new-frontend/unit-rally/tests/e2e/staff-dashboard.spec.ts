import { test, expect } from "@playwright/test";
test("staff fixture supports scoped assignment, suspension, resume and invitation resend/cancel", async ({
  page,
}) => {
  await page.goto("/staff-demo");
  await expect(page.getByRole("note")).toContainText("DEMO ONLY");
  await page
    .getByRole("combobox", { name: "Property context", exact: true })
    .selectOption({ label: "Gulmohar Heights" });
  const card = page.locator("article").filter({
    has: page.getByRole("heading", {
      name: "Synthetic Sana Malik",
      exact: true,
    }),
  });
  await card
    .getByRole("button", { name: "Assign property role", exact: true })
    .click();
  await page
    .getByRole("combobox", {
      name: "Approved role for this scope",
      exact: true,
    })
    .selectOption({ label: "Synthetic property reader — fixture only" });
  await page
    .getByLabel("Grant starts", { exact: false })
    .fill(new Date(Date.now() - 1000).toISOString());
  await page.getByLabel("Explicitly allow no grant end date").check();
  await page
    .getByRole("button", { name: "Review access change", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm access change", exact: true })
    .click();
  await card.getByRole("button", { name: "Details", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Gulmohar Heights");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await card
    .getByRole("button", { name: "Suspend access", exact: true })
    .click();
  await page
    .getByLabel("Reason", { exact: true })
    .fill("Synthetic access review");
  await page
    .getByRole("button", { name: "Review access change", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm access change", exact: true })
    .click();
  await expect(card).toContainText("Access: suspended");
  await card
    .getByRole("button", { name: "Resume access", exact: true })
    .click();
  await page
    .getByLabel("Reason", { exact: true })
    .fill("Synthetic review completed");
  await page
    .getByRole("button", { name: "Review access change", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm access change", exact: true })
    .click();
  await expect(card).toContainText("Access: active");
  await page.getByRole("button", { name: "Invite staff", exact: true }).click();
  await page
    .getByLabel("Recipient email")
    .fill("synthetic.invitee@example.invalid");
  await page
    .getByRole("combobox", {
      name: "Approved role for this scope",
      exact: true,
    })
    .selectOption({ label: "Synthetic property reader — fixture only" });
  await page
    .getByLabel("Grant starts", { exact: false })
    .fill(new Date().toISOString());
  await page.getByLabel("Explicitly allow no grant end date").check();
  await page
    .getByLabel("Invitation expires", { exact: false })
    .fill(new Date(Date.now() + 1800000).toISOString());
  await page
    .getByRole("button", { name: "Review access change", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm access change", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Resend invitation", exact: true })
    .click();
  await page
    .getByLabel("Invitation expires", { exact: false })
    .fill(new Date(Date.now() + 3600000).toISOString());
  await page
    .getByRole("button", { name: "Review access change", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm access change", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Cancel invitation", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Review access change", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm access change", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Resend invitation", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText(/No email sent/, { exact: false })).toBeVisible();
});
test("dashboard and delegated fixtures show only permitted properties and no self-escalation controls", async ({
  page,
}) => {
  await page.goto("/operations-demo");
  await expect(page.getByTestId("building-count")).toHaveText("3");
  await expect(page.getByTestId("unit-count")).toHaveText("4");
  await page
    .getByRole("combobox", { name: "Authorized property", exact: true })
    .selectOption({ label: "Gulmohar Heights" });
  await expect(page.getByTestId("building-count")).toHaveText("1");
  await expect(page.getByTestId("unit-count")).toHaveText("3");
  await page
    .getByRole("combobox", { name: "Permission fixture", exact: true })
    .selectOption("manager");
  await expect(
    page.getByRole("heading", { name: "Property overview", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("unit-count")).toHaveText("3");
  await expect(
    page.locator("article").filter({ hasText: "Margalla Courtyard" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Staff access", exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: "Delegated property access",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByLabel("Exact membership reference")
    .fill("50000000-0000-4000-8000-000000000003");
  await expect(
    page.getByRole("heading", { name: "Synthetic Sana Malik", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Suspend access", exact: true }),
  ).toHaveCount(0);
  await page
    .getByLabel("Exact membership reference")
    .fill("50000000-0000-4000-8000-000000000002");
  await expect(
    page.getByRole("heading", { name: "Synthetic Bilal Ahmed", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("combobox", { name: "Permission fixture", exact: true })
    .selectOption("restricted");
  await expect(page.getByTestId("unit-count")).toHaveText("1");
  await expect(
    page.getByRole("button", { name: "Staff access", exact: true }),
  ).toHaveCount(0);
});
test("live staff/dashboard deep links and direct API guesses remain closed", async ({
  page,
  request,
}) => {
  for (const route of ["/secure/team", "/secure/dashboard"]) {
    await page.goto(route + "?companyId=60000000-0000-4000-8000-000000000001");
    await expect(
      page.getByRole("heading", {
        name: "Staff and dashboard activation pending",
      }),
    ).toBeVisible();
    await expect(page.locator("article")).toHaveCount(0);
  }
  expect(
    (
      await request.get(
        "/api/access?companyId=60000000-0000-4000-8000-000000000001",
      )
    ).status(),
  ).toBe(503);
  expect(
    (
      await request.post("/api/staff/assign", {
        data: { companyId: "forged", role: "Company Admin" },
      })
    ).status(),
  ).toBe(404);
});
