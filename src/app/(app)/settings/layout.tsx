import { requireAdmin } from "@/server/access";
import { SettingsFrame } from "./tabs";

export const metadata = { title: "Settings" };

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <SettingsFrame>{children}</SettingsFrame>;
}
