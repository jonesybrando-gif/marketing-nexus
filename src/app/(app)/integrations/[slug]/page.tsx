import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import type { ComponentType } from "react";
import { requireAgencyStaff } from "@/server/access";
import { integrationStatus } from "@/server/integrations/registry";
import { AD_PLATFORM, isConnectionKey, loadConnectionRows, type ConnectionKey } from "@/server/integrations/connection-rows";
import { CallRailCard } from "@/components/data-sources/cards/callrail-card";
import { DataForSeoCard } from "@/components/data-sources/cards/dataforseo-card";
import { GoogleDataSourceCard } from "@/components/data-sources/cards/google-card";
import { MetaOrganicCard } from "@/components/data-sources/cards/meta-organic-card";
import { SettingsFrame } from "../../settings/tabs";
import { ConnectionStatus, ConnectionTile } from "../connection-list";
import { AdPlatformManage } from "../ad-platform-manage";

export const dynamic = "force-dynamic";

/** The management view for each data source: logins, linked items, sync details and setup notes. */
const SOURCE_VIEW: Partial<Record<ConnectionKey, ComponentType>> = {
  google: GoogleDataSourceCard,
  "meta-organic": MetaOrganicCard,
  callrail: CallRailCard,
  dataforseo: DataForSeoCard,
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return { title: isConnectionKey(slug) ? "Manage connection" : "Connections" };
}

/** Manage one integration (brief section 21): everything the Connections row leaves out. */
export default async function ManageConnectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isConnectionKey(slug)) notFound();
  const user = await requireAgencyStaff();
  const admin = user.role === "AGENCY_ADMIN";
  const row = (await loadConnectionRows(user.agencyId)).find((r) => r.key === slug)!;
  const platform = AD_PLATFORM[slug];
  const info = platform ? integrationStatus().find((i) => i.platform === platform) : null;
  const Source = SOURCE_VIEW[slug];

  const body = (
    <div className="flex max-w-[900px] flex-col gap-5">
      <div>
        <Link href="/integrations" className="inline-flex min-h-8 items-center gap-1 text-sm text-text-2 hover:text-text"><ChevronLeft className="h-4 w-4" aria-hidden /> Connections</Link>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          <ConnectionTile tile={row.tile} size="lg" />
          {admin ? <h2 className="type-page-title text-text">{row.name}</h2> : <h1 className="type-page-title text-text">{row.name}</h1>}
          <ConnectionStatus row={row} />
        </div>
      </div>
      <section className="card-frame card-pad">
        {info ? <AdPlatformManage user={user} info={info} /> : Source ? <Source /> : null}
      </section>
    </div>
  );
  if (admin) return <SettingsFrame>{body}</SettingsFrame>;
  return <div className="mx-auto w-full max-w-[1000px]">{body}</div>;
}
