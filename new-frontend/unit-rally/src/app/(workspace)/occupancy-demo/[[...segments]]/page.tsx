import { OccupancyWorkspace } from "@/components/occupancy/workspace";
export default async function Page({
  params,
}: {
  params: Promise<{ segments?: string[] }>;
}) {
  const { segments } = await params;
  return (
    <OccupancyWorkspace
      view="occupancy"
      unitId={segments?.[0] === "units" ? segments[1] : undefined}
    />
  );
}
