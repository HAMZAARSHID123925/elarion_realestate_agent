import { FloorDetail } from "@/components/workspace/portfolio";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <FloorDetail id={id} />;
}
