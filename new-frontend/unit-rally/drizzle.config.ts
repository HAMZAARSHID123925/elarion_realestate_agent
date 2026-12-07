import { defineConfig } from "drizzle-kit";

// Offline SQL generation only. Deliberately no credentials or apply configuration.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema.ts",
  out: "./db/migrations",
  strict: true,
  verbose: false,
});
