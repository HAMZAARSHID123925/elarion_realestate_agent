import type { BetterAuthOptions } from "better-auth";
import {
  authUser,
  authSession,
  authAccount,
  authVerification,
} from "../../lib/db/schema";

/** Inert preparation only. No betterAuth(), adapter instance, credentials or routes. */
export const preparedAuthOptions = {
  emailAndPassword: {
    enabled: false,
    disableSignUp: true,
    requireEmailVerification: true,
  },
  session: { cookieCache: { enabled: false } },
  account: { accountLinking: { enabled: false } },
  socialProviders: {},
  disabledPaths: ["/sign-up/email"],
  advanced: { useSecureCookies: true },
} satisfies BetterAuthOptions;

export const preparedAuthSchema = {
  user: authUser,
  session: authSession,
  account: authAccount,
  verification: authVerification,
} as const;
// Login mechanism, baseURL/origins, email transport, sessions/rate limits and
// restricted Auth-role policies must be reviewed before any real instance exists.
