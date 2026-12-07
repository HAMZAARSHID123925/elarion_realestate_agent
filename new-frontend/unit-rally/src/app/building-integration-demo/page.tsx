import { BuildingIntegrationFixture } from "@/components/buildings/integration-fixture";
import { z } from "zod";
/** Explicit isolated UI fixture; never selected by a failed live request. */
export default async function IntegrationDemoPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; propertyId?: string }>;
}) {
  const q = await searchParams,
    kind = z.enum(["building", "block", "floor", "unit"]).safeParse(q.kind),
    property = z.uuid().safeParse(q.propertyId);
  return (
    <BuildingIntegrationFixture
      kind={kind.success ? kind.data : "building"}
      propertyId={property.success ? property.data : ""}
    />
  );
}
