import { defineConfig, devices } from "@playwright/test";
import { readFileSync } from "node:fs";
import { checkMilestoneF } from "./scripts/check-milestone-f";
import { z } from "zod";
// Opt-in only. No webServer, env loading, remote writes or generated credentials.
const a = z
  .object({
    status: z.literal("APPROVED"),
    scope: z.literal("F2_V2_SYNTHETIC_ACCEPTANCE_ONLY"),
    packageSha256: z.literal(checkMilestoneF().packageSha256),
    expiresAt: z.iso.datetime(),
  })
  .passthrough()
  .parse(
    JSON.parse(readFileSync(".unitrally/f-acceptance-approval.json", "utf8")),
  );
if (
  Date.parse(a.expiresAt) <= Date.now() ||
  Date.parse(a.expiresAt) > Date.now() + 3600000
)
  throw new Error("Unexpired acceptance authorization required");
const origin = process.env.BETTER_AUTH_URL;
if (
  !origin ||
  !/^https:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(origin)
)
  throw new Error("Explicit trusted loopback HTTPS origin required");
export default defineConfig({
  testDir: "./tests/neon",
  workers: 1,
  retries: 0,
  fullyParallel: false,
  reporter: "list",
  use: {
    baseURL: origin,
    trace: "off",
    screenshot: "off",
    video: "off",
    ignoreHTTPSErrors: false,
  },
  projects: [
    { name: "neon-desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "neon-mobile",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 375, height: 812 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
