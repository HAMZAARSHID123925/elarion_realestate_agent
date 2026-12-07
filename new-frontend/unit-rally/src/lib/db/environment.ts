/** No network access. Never include supplied values in configuration errors. */
export function readDatabaseUrl(
  environment: Readonly<Record<string, string | undefined>>,
  kind: "application" | "migration",
): string {
  const key = kind === "application" ? "DATABASE_URL" : "DATABASE_URL_DIRECT";
  const value = environment[key];
  if (!value?.trim())
    throw new Error(
      `Missing ${key}. Run npm run env:setup and paste the ${kind === "application" ? "pooled" : "direct"} Neon URL into .env.local. The demo does not require it.`,
    );
  let url: URL;
  try {
    url = new URL(value);
    decodeURIComponent(url.username);
    decodeURIComponent(url.password);
    decodeURIComponent(url.pathname);
  } catch {
    throw new Error(
      `Invalid ${key}. Enter a PostgreSQL connection URL in .env.local; values are never logged.`,
    );
  }
  const pooled = url.hostname.split(".")[0]?.endsWith("-pooler");
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !url.hostname.endsWith(".neon.tech") ||
    !url.username ||
    !url.password ||
    url.pathname.length < 2 ||
    url.hash ||
    (url.port && url.port !== "5432") ||
    !["require", "verify-full"].includes(
      url.searchParams.get("sslmode") ?? "",
    ) ||
    url.searchParams.getAll("sslmode").length !== 1 ||
    url.searchParams.getAll("channel_binding").length > 1 ||
    (url.searchParams.has("channel_binding") &&
      !["require", "prefer"].includes(
        url.searchParams.get("channel_binding") ?? "",
      )) ||
    [...url.searchParams.keys()].some(
      (key) => !["sslmode", "channel_binding"].includes(key),
    ) ||
    (kind === "application" ? !pooled : pooled)
  ) {
    throw new Error(
      `Unsafe ${key} configuration. Use a PostgreSQL URL, a Neon ${kind === "application" ? "pooled (-pooler)" : "direct (unpooled)"} hostname, credentials, database name, default/5432 port, sslmode=require or verify-full, and optional channel_binding=require or prefer. Duplicate/other options are rejected. Values are not logged.`,
    );
  }
  return value;
}

/** Explicit fields prevent pg URL/libpq options from overriding strict TLS. */
export function readConnectionOptions(
  environment: Readonly<Record<string, string | undefined>>,
  kind: "application" | "migration",
) {
  const url = new URL(readDatabaseUrl(environment, kind));
  return {
    host: url.hostname,
    port: 5432,
    database: decodeURIComponent(url.pathname.slice(1)),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    ssl: { rejectUnauthorized: true as const, servername: url.hostname },
    enableChannelBinding: true,
    channelBindingRequired:
      url.searchParams.get("channel_binding") === "require",
  };
}

export function readRuntimeConnectionOptions(
  environment: Readonly<Record<string, string | undefined>>,
) {
  const options = readConnectionOptions(environment, "application");
  if (options.user !== "unitrally_runtime")
    throw new Error(
      "DATABASE_URL must use the dedicated unitrally_runtime role. Elevated/admin credentials cannot be used for ordinary application access.",
    );
  return options;
}
