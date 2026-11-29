import { requireAgencyStaff } from "@/server/access";
import { loadConnectionRows } from "@/server/integrations/connection-rows";
import { Banner } from "@/components/ui/banner";
import { SettingsFrame } from "../settings/tabs";
import { ConnectionList } from "./connection-list";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connections" };

/**
 * Connections: one row per integration with its status and one action
 * (brief section 21). Logins, account mappings, sync details, setup notes and
 * troubleshooting are in each integration's management view (/integrations/<key>).
 */
export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireAgencyStaff();
  const { error } = await searchParams;
  const admin = user.role === "AGENCY_ADMIN";
  const rows = await loadConnectionRows(user.agencyId);

  const body = (
    <>
      <div>
        {admin ? <h2 className="type-section-title text-text">Connections</h2> : <h1 className="type-page-title text-text">Connections</h1>}
        <p className="type-small text-text-3">Read-only: we never change a campaign, budget or website.</p>
      </div>
      {error && (
        <Banner tone="critical" role="alert">
          {error.endsWith("_not_configured") ? "That platform can't be connected yet: it isn't set up on the server." : error}
        </Banner>
      )}
      <ConnectionList title="Advertising" rows={rows.filter((r) => r.group === "ads")} admin={admin} />
      <ConnectionList title="Website, SEO and calls" rows={rows.filter((r) => r.group === "data")} admin={admin} />
    </>
  );

  // Administrators see Connections inside Settings; account managers reach it directly.
  if (admin) return <SettingsFrame>{body}</SettingsFrame>;
  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-5">
      {body}
    </div>
  );
}
