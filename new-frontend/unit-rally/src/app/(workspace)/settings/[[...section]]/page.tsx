import { SettingsPage } from "@/components/workspace/secondary";
export const metadata = { title: "Settings" };
export default async function Page({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const { section } = await params;
  return <SettingsPage key={section?.[0]} tab={section?.[0]} />;
}
