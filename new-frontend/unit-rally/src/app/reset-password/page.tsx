import Link from "next/link";
import { getAuth } from "@/server/auth/runtime";
import { PasswordResetForm } from "@/components/auth/password-reset-form";
import { AuthFrame } from "@/components/auth/auth-frame";
export const dynamic = "force-dynamic";
export const metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams,
    active = getAuth() !== null;
  return (
    <AuthFrame
      title={token ? "Reset your password" : "Password reset"}
      description={
        token
          ? "Choose a new password for your invited account."
          : "Enter your work email. Eligible accounts receive recovery instructions."
      }
    >
      <PasswordResetForm token={token} disabled={!active} />
      {!active && (
        <p
          role="status"
          className="mt-5 rounded-lg bg-surface-muted p-4 text-sm leading-6"
        >
          Password recovery is awaiting security and email activation. No email
          is sent from this page.
        </p>
      )}
      <Link className="mt-6 block text-sm text-primary underline" href="/login">
        Return to sign in
      </Link>
    </AuthFrame>
  );
}
