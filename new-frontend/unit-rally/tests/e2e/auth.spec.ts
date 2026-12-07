import { test, expect } from "@playwright/test";
test("protected workspace denies access and login truthfully exposes no registration", async ({
  page,
  request,
}) => {
  await page.goto("/secure");
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("heading", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Secure sign-in is awaiting activation"),
  ).toBeVisible();
  await expect(page.locator("input[type=password]")).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeDisabled();
  const signup = await request.post("/api/auth/sign-up/email", {
    data: { email: "fake@example.invalid", password: "fake" },
  });
  expect(signup.status()).toBe(404);
  const session = await request.get("/api/auth/get-session");
  expect(session.status()).toBe(503);
  expect(session.headers()["cache-control"]).toBe("no-store");
  expect(
    (
      await request.post("/api/auth/sign-in/email", {
        data: { email: "fake@example.invalid", password: "synthetic" },
      })
    ).status(),
  ).toBe(503);
  await page.goto("/reset-password");
  await expect(
    page.getByText(
      "Password recovery is awaiting security and email activation. No email is sent from this page.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Request password reset", exact: true }),
  ).toBeDisabled();
  await page.goto("/login");
  await page.getByRole("link", { name: "Open the disconnected demo" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("invitation activation stays inactive and clears capability fragments without creating accounts", async ({
  page,
  request,
}) => {
  await page.goto(
    "/activate#capability=synthetic-only&challenge=synthetic-only",
  );
  await expect(
    page.getByRole("heading", { name: "Activate invited access" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Invitation and company activation are awaiting security approval. No account or company is created from this page.",
    ),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/activate$/);
  await expect(page.locator("input[type=password]")).toHaveCount(0);
  const response = await request.post("/api/onboarding/enroll", {
    data: { capability: "synthetic-only" },
  });
  expect(response.status()).toBe(503);
  expect(response.headers()["cache-control"]).toBe("no-store");
  const registration = await request.post("/api/onboarding/prepare-company", {
    data: { name: "forbidden" },
  });
  expect(registration.status()).toBe(404);
});
