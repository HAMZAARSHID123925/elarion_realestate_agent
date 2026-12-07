import { z } from "zod";
/** Conservative technical defaults for review; not approval of live activation. */
export const securityDefaults = Object.freeze({
  sessionExpiresIn: 8 * 60 * 60,
  sessionUpdateAge: 30 * 60,
  resetExpiresIn: 15 * 60,
  verificationExpiresIn: 15 * 60,
  minPasswordLength: 15,
  maxPasswordLength: 128,
  invitationExpiresIn: 24 * 60 * 60,
  contextExpiresIn: 30,
  rateWindow: 60,
  rateMax: 10,
});

/** Matches the selected SDK's lowercase email identity; no dots/plus stripping. */
export function canonicalEmail(value: string) {
  const email = value.trim();
  if (
    !/^[\x21-\x7e]+@[\x21-\x7e]+$/.test(email) ||
    email.length > 254 ||
    email.split("@").length !== 2 ||
    !z.email().safeParse(email).success
  )
    throw new Error("Unsupported email address");
  return email.toLowerCase();
}
