import { prisma } from "@/server/db";
import type { SessionUser } from "@/lib/access";
import type { EmptyKind } from "@/lib/empty-states";
import type { ClientTabKey, SetupPanel } from "@/lib/client-tabs";
import { EmptyState } from "@/components/ui/empty-state";
import type { ClientSourceKind } from "@/server/data-sources/client-link";
import { ConnectSourceDrawer } from "./connect-source";

// The "nothing to show yet" state of a client tab fed by CallRail, Google
// Analytics or Search Console: a heading, one sentence and one action, with
// the action only for people allowed to take it (agency admins connect and
// link data sources; everyone else is told who can).

const SOURCE: Record<ClientSourceKind, { name: string; title: string; message: string; action: string; panel: SetupPanel; tab: ClientTabKey; history: string }> = {
  CALLRAIL_COMPANY: { name: "CallRail", title: "Connect CallRail", message: "See calls, where they came from and the call log.", action: "Connect CallRail", panel: "callrail", tab: "callrail", history: "call history" },
  GA4_PROPERTY: { name: "Google Analytics", title: "Connect Google Analytics", message: "See website visits, goals completed and where visitors come from.", action: "Connect Account", panel: "ga4", tab: "analytics", history: "Google Analytics history" },
  GSC_SITE: { name: "Search Console", title: "Connect Search Console", message: "See what people search for on Google and how often they click through.", action: "Connect Account", panel: "gsc", tab: "gsc", history: "Search Console history" },
};

/** Who to ask, for people who can't connect data sources themselves. */
export async function adminNames(agencyId: string): Promise<string> {
  const admins = await prisma.user.findMany({ where: { agencyId, role: "AGENCY_ADMIN", deactivatedAt: null }, select: { name: true }, orderBy: { createdAt: "asc" }, take: 3 });
  const names = admins.map((a) => a.name).filter(Boolean);
  return names.length ? `an agency admin (${names.slice(0, 2).join(" or ")})` : "an agency admin";
}

export async function SourceSetupState({ kind, state, clientId, clientName, user, setupOpen = false, error }: {
  kind: ClientSourceKind;
  state: Extract<EmptyKind, "not-connected" | "connection-failed" | "syncing">;
  clientId: string;
  clientName: string;
  user: SessionUser;
  /** ?setup=<panel> asked for the connect panel (e.g. back from Google's sign-in). */
  setupOpen?: boolean;
  /** The sync error, for the connection-failed state. */
  error?: string | null;
}) {
  const s = SOURCE[kind];
  const staff = user.role !== "CLIENT_USER";
  const admin = user.role === "AGENCY_ADMIN";
  const back = `/clients/${clientId}?tab=${s.tab}`;
  const connect = admin ? (
    <ConnectSourceDrawer
      clientId={clientId}
      clientName={clientName}
      kind={kind}
      panel={s.panel}
      label={state === "connection-failed" ? "Reconnect" : s.action}
      title={s.title}
      defaultOpen={setupOpen}
      doneHref={back}
      googleConnectHref={kind === "CALLRAIL_COMPANY" ? undefined : `/api/data-sources/google/connect?client=${clientId}&back=${encodeURIComponent(`${back}&setup=${s.panel}`)}`}
    />
  ) : null;
  const ask = staff && !admin ? ` Only ${await adminNames(user.agencyId)} can connect ${s.name}.` : "";

  if (state === "syncing") {
    return (
      <div className="card-frame">
        <EmptyState kind="syncing" headingLevel={2} title={`Importing ${s.history}`} message="This usually takes a few minutes. Refresh the page to see it." />
      </div>
    );
  }
  if (state === "connection-failed") {
    return (
      <div className="card-frame">
        <EmptyState kind="connection-failed" headingLevel={2} title={`${s.name} stopped syncing`} message={<>{staff && error ? `${error}` : "The connection stopped working, so this data isn't updating."}{ask}</>}>
          {connect}
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="card-frame">
      <EmptyState
        kind="not-connected"
        headingLevel={2}
        title={staff ? s.title : `${s.name} isn't set up yet`}
        message={staff ? <>{s.message}{ask}</> : "Your agency can connect it."}
      >
        {connect}
      </EmptyState>
    </div>
  );
}
