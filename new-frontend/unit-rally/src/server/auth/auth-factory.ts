import { betterAuth, type BetterAuthOptions } from "better-auth";
import { drizzleAdapter, type DB } from "@better-auth/drizzle-adapter";
import { preparedAuthOptions, preparedAuthSchema } from "./prepared-options";
import { permitUserCreation, permitCredentialCreation } from "./enrollment";
import { securityDefaults } from "./security-defaults";

export interface SecurityEmail {
  kind: "invitation" | "verification" | "password-reset";
  recipient: string;
  url: string;
}

/** Prepared email/password integration; caller supplies a restricted adapter.
 * Public signup denies. Only verified invitation enrollment may create identities. */
export function createAuth(
  db: DB,
  settings: {
    secret: string;
    origin: string;
    sessionExpiresIn?: number;
    sessionUpdateAge?: number;
    deliverEmail?: (message: SecurityEmail) => Promise<void>;
  },
) {
  let origin: URL;
  try {
    origin = new URL(settings.origin);
  } catch {
    throw new Error("Invalid server authentication configuration");
  }
  const expiresIn =
    settings.sessionExpiresIn ?? securityDefaults.sessionExpiresIn;
  const updateAge =
    settings.sessionUpdateAge ?? securityDefaults.sessionUpdateAge;
  if (
    origin.protocol !== "https:" ||
    origin.origin !== settings.origin ||
    settings.secret.length < 32 ||
    !Number.isSafeInteger(expiresIn) ||
    expiresIn <= 0 ||
    !Number.isSafeInteger(updateAge) ||
    updateAge <= 0 ||
    updateAge >= expiresIn
  )
    throw new Error("Invalid server authentication configuration");
  const options = {
    ...preparedAuthOptions,
    appName: "UnitRally",
    baseURL: origin.origin,
    secret: settings.secret,
    trustedOrigins: [origin.origin],
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: securityDefaults.minPasswordLength,
      maxPasswordLength: securityDefaults.maxPasswordLength,
      resetPasswordTokenExpiresIn: securityDefaults.resetExpiresIn,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url, token }) => {
        if (!user.emailVerified) return;
        if (!settings.deliverEmail)
          throw new Error("Email delivery unavailable");
        if (new URL(url).origin !== origin.origin)
          throw new Error("Untrusted authentication URL");
        const reset = new URL("/reset-password", origin.origin);
        reset.searchParams.set("token", token);
        await settings.deliverEmail({
          kind: "password-reset",
          recipient: user.email,
          url: reset.toString(),
        });
      },
    },
    emailVerification: {
      expiresIn: securityDefaults.verificationExpiresIn,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, url }) => {
        if (!settings.deliverEmail || new URL(url).origin !== origin.origin)
          throw new Error("Email delivery unavailable");
        await settings.deliverEmail({
          kind: "verification",
          recipient: user.email,
          url,
        });
      },
    },
    rateLimit: {
      enabled: true,
      window: securityDefaults.rateWindow,
      max: securityDefaults.rateMax,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 60, max: 3 },
        "/reset-password": { window: 60, max: 5 },
      },
    },
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: preparedAuthSchema,
      transaction: true,
    }),
    session: {
      cookieCache: { enabled: false },
      expiresIn,
      updateAge,
    },
    databaseHooks: {
      user: {
        create: { before: async (user) => permitUserCreation(user) },
        update: { before: async () => false as const },
      },
      account: {
        create: {
          before: async (account) => permitCredentialCreation(account),
        },
        update: {
          before: async (account, ctx) =>
            ctx?.path === "/reset-password" &&
            typeof account.password === "string" &&
            Object.keys(account).every((key) =>
              ["password", "updatedAt"].includes(key),
            ),
        },
      },
      session: {
        create: {
          before: async (_session, ctx) => ctx?.path === "/sign-in/email",
        },
      },
    },
    advanced: {
      useSecureCookies: true,
      defaultCookieAttributes: {
        httpOnly: true,
        secure: true,
        sameSite: "lax" as const,
      },
    },
    logger: { disabled: true },
  } satisfies BetterAuthOptions;
  return betterAuth(options);
}
