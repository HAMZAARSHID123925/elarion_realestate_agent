import Link from "next/link";
import { LoginForm } from "@/components/auth/login-form";
import { AuthFrame } from "@/components/auth/auth-frame";
import { getAuth } from "@/server/auth/runtime";
export default function LoginPage() {
  const active = getAuth() !== null;
  return (
    <AuthFrame
      title="Sign in"
      description="Welcome back. Access your company’s building management workspace."
    >
      <LoginForm activated={active} />
      {!active && (
        <div
          role="status"
          className="mt-5 rounded-lg border bg-surface-muted p-4 text-sm"
        >
          <h2 className="font-semibold">
            Secure sign-in is awaiting activation
          </h2>
          <p className="mt-2 leading-6 text-muted-foreground">
            Access is invitation-only. Email/password sign-in is prepared;
            restricted database access and email delivery still await
            activation. No account is created here.
          </p>
        </div>
      )}
      <Link
        className="mt-6 block text-center text-sm text-primary underline"
        href="/dashboard"
      >
        Open the disconnected demo
      </Link>
    </AuthFrame>
  );
}
