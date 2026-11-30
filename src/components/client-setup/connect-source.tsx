"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Plug } from "lucide-react";
import { linkClientSource, listClientSourceOptions, type ClientSourceKind, type ClientSourceOptions } from "@/server/data-sources/client-link";
import { CallRailKeyForm } from "@/components/data-sources/cards/callrail-key-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Banner } from "@/components/ui/banner";
import type { SetupPanel } from "@/lib/client-tabs";
import { SetupDrawer } from "./setup-panel";

// Client-scoped connect flow for CallRail, Google Analytics and Search Console,
// opened from the client's own tab with the client already chosen:
//   1. list what the agency's existing connections can see (no new connection),
//   2. choose, 3. confirm ("Link to <client>"), 4. back on the same tab, which
//   now shows the import in progress.
// With no agency connection yet: CallRail asks for the API key right here (the
// existing connect action), Google signs in and comes back to this panel.

const COPY: Record<ClientSourceKind, { provider: string; item: string; items: string; none: string }> = {
  CALLRAIL_COMPANY: { provider: "CallRail", item: "company", items: "companies", none: "No CallRail companies found in the connected account." },
  GA4_PROPERTY: { provider: "Google", item: "property", items: "properties", none: "This Google login can't see any Google Analytics properties." },
  GSC_SITE: { provider: "Google", item: "site", items: "sites", none: "This Google login can't see any Search Console sites." },
};

export interface ConnectSourceProps {
  clientId: string;
  clientName: string;
  kind: ClientSourceKind;
  panel: SetupPanel;
  /** Drawer button label, e.g. "Connect CallRail" or "Connect Account". */
  label: string;
  /** Drawer heading. */
  title: string;
  /** Open on load (?setup=<panel>, e.g. back from Google's sign-in). */
  defaultOpen?: boolean;
  /** Google only: start the agency's Google sign-in, returning to this client's tab with the panel open. */
  googleConnectHref?: string;
  /** Where to land once linked: this client's tab. */
  doneHref: string;
  variant?: "default" | "outline";
}

export function ConnectSourceDrawer(props: ConnectSourceProps) {
  return (
    <SetupDrawer panel={props.panel} label={props.label} title={props.title} defaultOpen={props.defaultOpen} variant={props.variant} icon={<Plug className="h-4 w-4" aria-hidden />}>
      <ConnectSourceBody {...props} />
    </SetupDrawer>
  );
}

function ConnectSourceBody({ clientId, clientName, kind, googleConnectHref, doneHref }: ConnectSourceProps) {
  const copy = COPY[kind];
  const [data, setData] = useState<ClientSourceOptions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [saving, startSaving] = useTransition();
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [done, setDone] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();

  const load = useCallback(() => {
    startLoading(async () => {
      setError(null);
      const r = await listClientSourceOptions(clientId, kind).catch(() => ({ error: "Couldn't load. Try again." }));
      if ("error" in r) setError(r.error);
      else setData(r);
    });
  }, [clientId, kind]);
  useEffect(load, [load]);

  const key = (o: { connectionId: string; externalId: string }) => `${o.connectionId}|${o.externalId}`;
  const selectable = data?.options.filter((o) => !o.current) ?? [];
  const picked = selectable.filter((o) => chosen.has(key(o)));
  const moving = picked.filter((o) => o.linkedTo);

  const submit = async () => {
    if (!picked.length) return;
    if (moving.length) {
      const ok = await confirm({
        title: `Move to ${clientName}?`,
        message: `${moving.map((o) => `${o.name} is linked to ${o.linkedTo}`).join("; ")}. It will sync for ${clientName} instead; data already imported stays with ${moving.length === 1 ? "that client" : "those clients"}.`,
        confirmLabel: "Move",
      });
      if (!ok) return;
    }
    startSaving(async () => {
      const r = await linkClientSource(clientId, kind, picked.map((o) => ({ connectionId: o.connectionId, externalId: o.externalId }))).catch(() => ({ error: "Couldn't link. Try again." }) as { ok?: string; error?: string });
      if (r.error) {
        setError(r.error);
        return;
      }
      setDone(r.ok ?? "Linked.");
      // Back on this client's tab, which now shows the import in progress. A full load, so the
      // streamed page renders fresh (in-place refreshes of this page can stall).
      window.location.assign(doneHref);
    });
  };

  if (done) {
    return <p role="status" className="type-body text-good-ink">{done}</p>;
  }
  if (loading && !data) {
    return <p role="status" className="type-body text-text-2">Loading {copy.items} from {copy.provider}…</p>;
  }

  // No agency connection yet: connect one here (CallRail key / Google sign-in), then choose for this client.
  if (data && data.connections.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <p className="type-body text-text-2">
          {kind === "CALLRAIL_COMPANY"
            ? `Your agency hasn't connected CallRail yet. Add the API key once; then choose ${clientName}'s company.`
            : `Your agency hasn't connected Google yet. Sign in once; then choose ${clientName}'s ${copy.item}.`}
        </p>
        {kind === "CALLRAIL_COMPANY" ? (
          <CallRailKeyForm submitLabel="Connect" onConnected={load} />
        ) : (
          googleConnectHref && <a href={googleConnectHref} className={buttonVariants({ className: "self-start max-md:min-h-11" })}>Sign in with Google</a>
        )}
        {error && <p role="alert" className="type-small text-critical-ink">{error}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {dialog}
      <p className="type-body text-text-2">Choose {clientName}&apos;s {copy.item}. About 13 months of history imports in the background.</p>
      {data?.connections.filter((c) => c.error).map((c) => (
        <Banner key={c.id} tone="warning" role="alert">
          <span className="block">{c.label}: {c.error}</span>
          {kind === "CALLRAIL_COMPANY" ? (
            <div className="mt-2"><CallRailKeyForm connectionId={c.id} submitLabel="Update key" onConnected={load} /></div>
          ) : (
            googleConnectHref && <a href={googleConnectHref} className="mt-1 inline-flex min-h-11 items-center font-medium underline md:min-h-0">Reconnect Google</a>
          )}
        </Banner>
      ))}
      {data && data.options.length === 0 && !data.connections.every((c) => c.error) && <p className="type-body text-text-2">{copy.none}</p>}
      {data && data.options.length > 0 && (
        <fieldset className="flex flex-col divide-y divide-border rounded-lg border border-border">
          <legend className="sr-only">{copy.provider} {copy.items}</legend>
          {data.options.map((o) => (
            <label key={key(o)} className={`flex items-start gap-3 px-4 py-3 text-sm ${o.current ? "" : "cursor-pointer hover:bg-surface-2"}`}>
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--brand)]"
                checked={o.current || chosen.has(key(o))}
                disabled={o.current || saving}
                onChange={(e) => setChosen((s) => {
                  const n = new Set(s);
                  if (e.target.checked) n.add(key(o));
                  else n.delete(key(o));
                  return n;
                })}
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-medium break-words">{o.name}</span>
                <span className="type-small break-all text-text-3">{[o.group, kind === "GSC_SITE" ? null : o.externalId].filter(Boolean).join(" · ")}</span>
                {o.current && <span className="type-small text-good-ink">Linked to {clientName}</span>}
                {!o.current && o.linkedTo && <span className="type-small text-text-2">Linked to {o.linkedTo}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {error && <p role="alert" className="type-small text-critical-ink">{error}</p>}
      {data && selectable.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={() => void submit()} disabled={saving || picked.length === 0} className="max-md:min-h-11">
            {saving ? "Linking…" : `Link to ${clientName}`}
          </Button>
          {picked.length === 0 && <span className="type-small text-text-3">Choose a {copy.item} first.</span>}
        </div>
      )}
    </div>
  );
}
