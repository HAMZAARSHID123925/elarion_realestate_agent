import { test, expect } from "@playwright/test";
test("redesigned mobile navigation and page search lead to usable workspace pages", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: test.info().outputPath("dashboard.png"),
    fullPage: true,
  });
  if (test.info().project.name === "mobile") {
    await page
      .getByRole("button", { name: "Open navigation", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Close navigation", exact: true }),
    ).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("navigation", { name: "Main navigation" }),
    ).toBeHidden();
    await page
      .getByRole("button", { name: "Open navigation", exact: true })
      .click();
  }
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Units", exact: true })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Units");
  await page.screenshot({
    path: test.info().outputPath("units.png"),
    fullPage: true,
  });
  await expect(
    page.getByRole("button", { name: "Add demo unit", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("combobox", { name: "Building", exact: true })
    .selectOption({ label: "Gulmohar Heights" });
  await page
    .getByRole("button", { name: "Add demo unit", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("textbox", { name: "Unit number (required)", exact: true })
    .fill("UI-501");
  await page.getByRole("button", { name: "Review demo change" }).click();
  await page.getByRole("button", { name: "Confirm demo save" }).click();
  await expect(
    page.getByRole("heading", { name: "UI-501", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /Find a workspace page|Search/ })
    .click();
  await page.getByLabel("Search navigation").fill("activity");
  await page
    .getByRole("dialog")
    .getByRole("link", { name: "Activity", exact: true })
    .click();
  await expect(page.getByText("UI-501", { exact: true })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "No activity this session" }),
  ).toBeVisible();
});
test("settings are explicit demo preferences; auth states provide safe navigation", async ({
  page,
}) => {
  await page.goto("/settings/company");
  await page
    .getByLabel("Company display name")
    .fill("Synthetic Islamabad Operations");
  await page.getByRole("button", { name: "Apply demo preferences" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Nothing was sent to a server",
  );
  for (const [path, title] of [
    ["/invitation-expired", "Invitation expired"],
    ["/access-denied", "Access denied"],
    ["/session-expired", "Session expired"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
});
test("floor detail and responsive unit details use the shared demo hierarchy", async ({
  page,
}) => {
  await page.goto("/floors/g-east");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Floor 1");
  await expect(
    page.getByRole("heading", { name: "E-101", exact: true }),
  ).toBeVisible();
  await page.goto("/units");
  await page.getByRole("button", { name: /E-101.*Gulmohar/ }).click();
  await expect(page.getByRole("dialog")).toContainText("East Tower");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("Phase 1 presentation routes render without client errors or horizontal overflow", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const route of [
    "/buildings",
    "/staff-demo",
    "/operations-demo",
    "/building-integration-demo",
    "/units",
    "/floors/g-east",
    "/settings/company",
    "/settings/workspace",
    "/settings/profile",
    "/settings/account",
    "/settings/access",
    "/login",
    "/activate",
    "/forgot-password",
  ]) {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if (route === "/staff-demo")
      await expect(
        page.getByRole("heading", {
          name: "Synthetic Sana Malik",
          exact: true,
        }),
      ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      route,
    ).toBe(true);
    if (["/buildings", "/staff-demo", "/login"].includes(route)) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: test.info().outputPath(route.slice(1) + ".png"),
        fullPage: true,
      });
    }
  }
  expect(errors).toEqual([]);
});
