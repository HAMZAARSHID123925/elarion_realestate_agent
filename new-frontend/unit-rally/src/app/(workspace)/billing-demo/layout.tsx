import type { ReactNode } from "react";
import { BillingDemoProvider } from "@/components/billing/provider";
export default function BillingLayout({ children }: { children: ReactNode }) {
  return <BillingDemoProvider>{children}</BillingDemoProvider>;
}
