import { BuildingsWorkspace } from "@/components/buildings/buildings-workspace";

export default async function BuildingsPage({
  params,
}: {
  params: Promise<{ segments?: string[] }>;
}) {
  const { segments = [] } = await params;
  return <BuildingsWorkspace key={segments.join("/")} segments={segments} />;
}
