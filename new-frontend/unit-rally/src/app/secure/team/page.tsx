import { SecureOperationsEntry } from "@/app/secure/operations-entry";
export const dynamic = "force-dynamic";
export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<{
    companyId?: string;
    propertyId?: string;
    delegated?: string;
  }>;
}) {
  return <SecureOperationsEntry search={await searchParams} screen="staff" />;
}
