import { SecureOperationsEntry } from "@/app/secure/operations-entry";
export const dynamic = "force-dynamic";
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    companyId?: string;
    propertyId?: string;
    view?: string;
  }>;
}) {
  return (
    <SecureOperationsEntry search={await searchParams} screen="dashboard" />
  );
}
