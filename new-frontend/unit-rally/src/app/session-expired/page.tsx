import Link from "next/link";
import { AuthFrame } from "@/components/auth/auth-frame";
export default function Page() {
  return (
    <AuthFrame
      title="Session expired"
      description="Sign in again to continue. Your permissions will be checked before workspace access."
    >
      <Link
        href="/login"
        className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground"
      >
        Sign in again
      </Link>
    </AuthFrame>
  );
}
