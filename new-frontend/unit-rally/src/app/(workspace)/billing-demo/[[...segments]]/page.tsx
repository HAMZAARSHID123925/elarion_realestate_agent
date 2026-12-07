import { BillingWorkspace } from "@/components/billing/workspace";
export default async function BillingDemo({
  params,
}: {
  params: Promise<{ segments?: string[] }>;
}) {
  const { segments = [] } = await params;
  return <BillingWorkspace view={segments[0] ?? "overview"} id={segments[1]} />;
}
