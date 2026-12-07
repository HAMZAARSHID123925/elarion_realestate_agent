/** Only a fresh provider lookup can construct a trusted principal. No cookie claims. */
export type SessionReader = (input: {
  headers: Headers;
  query: { disableCookieCache: true; disableRefresh: true };
}) => Promise<{
  user: { id: string; email: string; emailVerified: boolean };
  session: { id: string; userId: string; expiresAt: Date };
} | null>;

const trusted = new WeakSet<object>();
export type Principal = Readonly<{
  subject: string;
  sessionId: string;
  email: string;
  expiresAt: number;
}>;
export async function resolvePrincipal(
  read: SessionReader,
  headers: Headers,
  now = Date.now(),
): Promise<Principal> {
  let result;
  try {
    result = await read({
      headers,
      query: { disableCookieCache: true, disableRefresh: true },
    });
  } catch {
    throw new Error("Authentication unavailable");
  }
  if (
    !result ||
    !result.user.id ||
    !result.session.id ||
    result.session.userId !== result.user.id ||
    result.user.emailVerified !== true ||
    !result.user.email ||
    !Number.isFinite(result.session.expiresAt.getTime()) ||
    result.session.expiresAt.getTime() <= now
  )
    throw new Error("Authentication required");
  const principal = Object.freeze({
    subject: result.user.id,
    sessionId: result.session.id,
    email: result.user.email,
    expiresAt: result.session.expiresAt.getTime(),
  });
  trusted.add(principal);
  return principal;
}
export function assertPrincipal(value: Principal): void {
  if (!trusted.has(value) || value.expiresAt <= Date.now())
    throw new Error("Fresh verified session required");
}
