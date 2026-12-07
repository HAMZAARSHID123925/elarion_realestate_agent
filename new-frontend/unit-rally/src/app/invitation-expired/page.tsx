import Link from "next/link";
import { AuthFrame } from "@/components/auth/auth-frame";
export default function Page() {
  return (
    <AuthFrame
      title="Invitation expired"
      description="This invitation can no longer be accepted. No workspace access has been granted."
    >
      <p className="rounded-lg border bg-surface-muted p-4 text-sm leading-6">
        Contact your inviting company administrator to request a replacement
        invitation. We cannot create access from an expired link.
      </p>
      <Link href="/login" className="mt-6 block text-sm text-primary underline">
        Back to sign in
      </Link>
    </AuthFrame>
  );
}
