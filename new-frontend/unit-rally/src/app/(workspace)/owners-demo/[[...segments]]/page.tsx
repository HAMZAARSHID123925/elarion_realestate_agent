import { OccupancyWorkspace } from "@/components/occupancy/workspace";
export default async function Page({
  params,
}: {
  params: Promise<{ segments?: string[] }>;
}) {
  const { segments } = await params;
  return <OccupancyWorkspace view="owners" id={segments?.[0]} />;
}
