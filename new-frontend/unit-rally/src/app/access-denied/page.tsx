import Link from "next/link";
import { AuthFrame } from "@/components/auth/auth-frame";
export default function Page() {
  return (
    <AuthFrame
      title="Access denied"
      description="You don’t have access to this page. Contact your company administrator if you expected access."
    >
      <Link
        href="/secure"
        className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground"
      >
        Back to authorized workspace
      </Link>
      <Link href="/login" className="mt-5 block text-sm text-primary underline">
        Sign in with another account
      </Link>
    </AuthFrame>
  );
}
