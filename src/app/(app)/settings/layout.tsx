import { requireAdmin } from "@/server/access";
import { SettingsTabs } from "./tabs";

export const metadata = { title: "Settings" };

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <SettingsTabs />
      </div>
      {children}
    </div>
  );
}
