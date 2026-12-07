import { existsSync } from "node:fs";
import { readDatabaseUrl } from "../src/lib/db/environment";

// Offline validation only. No driver imports, DNS lookups or database connections.
try {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  for (const kind of ["application", "migration"] as const) {
    try {
      readDatabaseUrl(process.env, kind);
      console.log(
        `${kind === "application" ? "DATABASE_URL" : "DATABASE_URL_DIRECT"}: valid syntax (target unverified).`,
      );
    } catch (error) {
      console.error(
        error instanceof Error
          ? error.message
          : "Invalid database configuration.",
      );
      process.exitCode = 1;
    }
  }
} catch {
  console.error(
    "Could not load .env.local. Check file permissions and KEY=value syntax. Values are not logged.",
  );
  process.exitCode = 1;
}
