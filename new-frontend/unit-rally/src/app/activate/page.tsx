import type { Metadata } from "next";
import Link from "next/link";
import { ActivationForm } from "@/components/auth/activation-form";
import { AuthFrame } from "@/components/auth/auth-frame";
import { getOnboardingRuntime } from "@/server/auth/onboarding-runtime";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Activate invited access | UnitRally",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};
export default function ActivatePage() {
  return (
    <AuthFrame
      title="Activate invited access"
      description="Join your company’s private workspace. Only the verified recipient can accept an invitation."
    >
      <ActivationForm active={getOnboardingRuntime() !== null} />
      <Link href="/login" className="mt-6 block text-sm text-primary underline">
        Return to sign in
      </Link>
    </AuthFrame>
  );
}
