import Link from "next/link";
import type { Platform } from "@prisma/client";
import { prisma } from "@/server/db";
import type { SessionUser } from "@/lib/access";
import { connectPath, MICROSOFT_GOOGLE_START_PATH, type IntegrationInfo, type IntegrationState } from "@/server/integrations/registry";
import { PLATFORM_LABEL } from "@/lib/platforms";
import { relativeTime } from "@/lib/time";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { DisconnectButton } from "./disconnect-button";
import { RenameConnection } from "./rename-connection";
import { TokenConnectForm } from "./token-connect-form";

const STATE_BADGE: Record<IntegrationState, { label: string; variant: "neutral" | "warning" | "info" | "good" }> = {
  not_implemented: { label: "Coming soon", variant: "neutral" },
  awaiting_credentials: { label: "Coming soon", variant: "neutral" },
  built_unverified: { label: "Not yet tested on a live account", variant: "info" },
  verified: { label: "Tested on live accounts", variant: "good" },
};

const CONNECTION_BADGE: Record<string, { label: string; variant: "good" | "warning" | "critical" | "neutral" }> = {
  ACTIVE: { label: "Connected", variant: "good" },
  NEEDS_REAUTH: { label: "Reconnect required", variant: "critical" },
  PENDING_APPROVAL: { label: "Waiting on platform approval", variant: "warning" },
  DISCONNECTED: { label: "Disconnected", variant: "neutral" },
};

/**
 * Management view for one ad platform (or Local Services, which uses the
 * Google Ads logins): each login with its linked accounts, sync state, errors
 * and expiry; the connect options; and the technical setup notes for admins.
 */
export async function AdPlatformManage({ user, info }: { user: SessionUser; info: IntegrationInfo }) {
  const admin = user.role === "AGENCY_ADMIN";
  const loginPlatform: Platform = info.slug ? info.platform : info.connectVia!;
  const [demo, connections] = await Promise.all([
    prisma.adAccount.count({ where: { client: { agencyId: user.agencyId }, isDemo: true, platform: info.platform } }),
    prisma.platformConnection.findMany({
      where: { agencyId: user.agencyId, credential: { isNot: null }, platform: loginPlatform },
      include: {
        credential: { select: { accessTokenExpiresAt: true, encryptedRefreshToken: true } },
        accounts: { select: { id: true, platform: true, status: true, lastSuccessfulSyncAt: true, syncRuns: { orderBy: { startedAt: "desc" }, take: 1, select: { status: true, error: true } } } },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  const available = info.state !== "awaiting_credentials" && info.state !== "not_implemented";
  const lsaLinked = info.slug ? 0 : connections.reduce((n, c) => n + c.accounts.filter((a) => a.platform === info.platform).length, 0);
  const badge = STATE_BADGE[info.state];

  return (
    <div className="flex flex-col gap-4">
      {info.slug && connections.length === 0 && <p className="type-small text-text-3">No login connected yet.</p>}
      {!info.slug && (
        <p className="text-sm text-text-2">
          {lsaLinked > 0 ? `${lsaLinked} linked account${lsaLinked === 1 ? "" : "s"} through your Google Ads logins. ` : "Uses your Google Ads connection. "}
          {admin &&
            (connections.length > 0
              ? <>Open “Choose accounts” on a <Link href="/integrations/google-ads" className="text-brand-text hover:underline">Google Ads login</Link> and pick clients in the “Local Services Ads” column.</>
              : available ? <>Connect Google Ads first.</> : null)}
        </p>
      )}

      {(info.slug ? connections : []).map((c) => {
        const cb = CONNECTION_BADGE[c.status];
        const failing = c.accounts.filter((a) => a.syncRuns[0]?.status === "FAILED").length;
        const lastSync = c.accounts.map((a) => a.lastSuccessfulSyncAt?.toISOString()).filter(Boolean).sort().at(-1) ?? null;
        // Tokens that cannot be refreshed (Meta Facebook Login) expire; warn ahead of time.
        const expiresAt = c.credential && !c.credential.encryptedRefreshToken ? c.credential.accessTokenExpiresAt : null;
        const daysLeft = expiresAt ? Math.floor((expiresAt.getTime() - Date.now()) / 86_400_000) : null;
        const slug = info.slug!;
        return (
          <div key={c.id} className="rounded-lg border border-border p-3 md:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{c.label}</span>
              <Badge variant={cb.variant}>{cb.label}</Badge>
            </div>
            <p className="mt-1 text-xs text-text-2">
              {c.accounts.length} linked account{c.accounts.length === 1 ? "" : "s"}
              {c.accounts.some((a) => a.platform === "GOOGLE_LSA") && ` (incl. ${c.accounts.filter((a) => a.platform === "GOOGLE_LSA").length} Local Services)`} · last successful sync {relativeTime(lastSync ?? null)}
              {failing > 0 && <span className="text-critical-ink"> · {failing} failing</span>}
            </p>
            {daysLeft !== null && c.status === "ACTIVE" && (
              <p className={`mt-1 text-xs ${daysLeft <= 7 ? "text-critical-ink" : "text-text-3"}`}>
                Authorization expires {expiresAt!.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                {daysLeft <= 7 && ": reconnect now to avoid a gap in syncing"}
              </p>
            )}
            {c.lastError && c.status !== "ACTIVE" && <p className="mt-1 text-xs text-critical-ink">{c.lastError}</p>}
            {c.status === "ACTIVE" && failing > 0 && (
              <p className="mt-1 text-xs text-critical-ink">Latest error: {c.accounts.find((a) => a.syncRuns[0]?.status === "FAILED")?.syncRuns[0]?.error}</p>
            )}
            {admin && (
              <div className="mt-2 flex flex-wrap gap-2">
                {c.status !== "DISCONNECTED" && <Link href={`/integrations/${slug}/${c.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>Choose accounts</Link>}
                {(c.status === "NEEDS_REAUTH" || (daysLeft !== null && daysLeft <= 7)) && <a href={connectPath(slug, c.identityProvider)} className={buttonVariants({ size: "sm" })}>Reconnect</a>}
                {c.status !== "DISCONNECTED" && <DisconnectButton connectionId={c.id} />}
              </div>
            )}
            {admin && c.status !== "DISCONNECTED" && <RenameConnection connectionId={c.id} label={c.label} />}
          </div>
        );
      })}

      {demo > 0 && <p className="text-xs text-info-ink">{demo} demo account{demo === 1 ? "" : "s"} use sample data for this platform.</p>}

      {info.slug && (
        admin && available ? (
          <div className="flex flex-col gap-3">
            <a href={`/api/integrations/${info.slug}/connect`} className={`${buttonVariants()} self-start`}>{connections.length ? "Connect another login" : `Connect ${PLATFORM_LABEL[info.platform]}`}</a>
            {info.googleSignIn && (
              <div className="-mt-1 flex flex-col gap-0.5">
                <a href={MICROSOFT_GOOGLE_START_PATH} className="self-start text-sm font-medium text-brand-text hover:underline">Use Google sign-in instead</a>
                <span className="text-xs text-text-3">Use this if you sign in to Microsoft Advertising with Google.</span>
              </div>
            )}
            {info.supportsTokenConnect && <TokenConnectForm platform={info.platform} />}
          </div>
        ) : (
          // One state: "Coming soon" never sits beside a Connect button.
          <p className="text-sm text-text-2">{!available ? "Not available to connect yet." : "Ask an administrator to connect it."}</p>
        )
      )}

      {/* Developer setup notes: admins only, folded away. */}
      {admin && (
        <Disclosure summary="Technical details">
          <div className="flex flex-col gap-2 rounded-md bg-surface-2 p-3 text-xs text-text-2">
            <p><Badge variant={badge.variant}>{badge.label}</Badge></p>
            <p>{info.api}</p>
            {info.missingEnv && info.missingEnv.length > 0 && <p className="text-warning-ink">Missing server settings: {info.missingEnv.join(", ")}</p>}
            <div>
              <p className="font-medium">Needed before connecting</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">{info.requirements.map((r) => <li key={r}>{r}</li>)}</ul>
            </div>
            <div>
              <p className="font-medium">Known limitations</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">{info.limitations.map((r) => <li key={r}>{r}</li>)}</ul>
            </div>
          </div>
        </Disclosure>
      )}
    </div>
  );
}
