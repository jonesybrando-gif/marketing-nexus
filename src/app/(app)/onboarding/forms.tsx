"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { PickableLogin } from "@/server/onboarding";
import { createClientFromAccountAction, saveFirstBudgetAction } from "./actions";
import { useFormSubmit } from "@/components/use-form-submit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select } from "@/components/ui/input";
import { PlatformIcon } from "@/components/platform-badge";
import { PLATFORM_LABEL } from "@/lib/platforms";
import { clientNameFromAccount } from "@/lib/onboarding";

/**
 * Re-renders the page every few seconds while something is still moving (the
 * first sync), so the step updates on its own. Stops after `maxMinutes`.
 */
export function AutoRefresh({ everyMs = 4000, maxMinutes = 15 }: { everyMs?: number; maxMinutes?: number }) {
  const router = useRouter();
  const [stopped, setStopped] = useState(false);
  useEffect(() => {
    const started = Date.now();
    const t = setInterval(() => {
      if (Date.now() - started > maxMinutes * 60_000) {
        clearInterval(t);
        setStopped(true);
        return;
      }
      if (document.visibilityState === "visible") router.refresh();
    }, everyMs);
    return () => clearInterval(t);
  }, [router, everyMs, maxMinutes]);
  return stopped ? (
    <p className="text-xs text-text-3" role="status">
      Still working. <button type="button" className="cursor-pointer text-brand-text hover:underline" onClick={() => router.refresh()}>Check again</button>
    </p>
  ) : null;
}

/** Step 2: choose the ad account; the client is created from it with the name prefilled. */
export function AccountPicker({ logins, unlinkedClients }: { logins: PickableLogin[]; unlinkedClients: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(createClientFromAccountAction, undefined);
  const form = useFormSubmit(action);
  const options = logins.flatMap((l) => l.accounts.map((a) => ({ ...a, login: l })));
  const first = options.length === 1 ? options[0] : null;
  const [chosen, setChosen] = useState(first ? `${first.login.id}|${first.externalId}` : "");
  const pick = options.find((o) => `${o.login.id}|${o.externalId}` === chosen) ?? null;
  const [name, setName] = useState(first ? clientNameFromAccount(first.name) : "");
  const [nameEdited, setNameEdited] = useState(false);
  const [target, setTarget] = useState("new");
  const choose = (key: string) => {
    setChosen(key);
    const o = options.find((x) => `${x.login.id}|${x.externalId}` === key);
    if (o && !nameEdited) setName(clientNameFromAccount(o.name));
  };

  return (
    <form {...form} className="flex flex-col gap-5">
      <input type="hidden" name="connection" value={pick?.login.id ?? ""} />
      <input type="hidden" name="account" value={pick?.externalId ?? ""} />
      {logins.map((l) => (
        <fieldset key={l.id} className="flex flex-col gap-2">
          <legend className="mb-2 flex items-center gap-2 text-sm font-medium">
            <PlatformIcon platform={l.platform} size="xs" /> {l.label}
          </legend>
          {l.error ? (
            <p className="rounded-lg border border-border bg-critical-bg px-4 py-3 text-sm text-critical-ink" role="alert">
              {l.error}{" "}
              <a className="font-medium underline" href={`/api/integrations/${l.slug}/connect?return=onboarding`}>Reconnect</a>
            </p>
          ) : l.accounts.length === 0 ? (
            <p className="text-sm text-text-3">This login can&apos;t see any advertising accounts. Try connecting with a different login.</p>
          ) : (
            <div className="flex max-h-[420px] flex-col divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {l.accounts.map((a) => {
                const key = `${l.id}|${a.externalId}`;
                return (
                  <label key={key} className="flex cursor-pointer items-start gap-3 px-4 py-3 text-sm hover:bg-surface-2">
                    <input type="radio" name="pick" value={key} checked={chosen === key} onChange={() => choose(key)} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="font-medium">
                        {a.name} {a.isTestAccount && <Badge variant="info">Test account</Badge>}
                      </span>
                      <span className="text-xs text-text-3">{[a.display, a.currency, a.timezone].filter(Boolean).join(" · ")}</span>
                      {a.statusNote && <span className="text-xs text-warning-ink">{a.statusNote}</span>}
                      {a.trackedBy.length > 0 && <span className="text-xs text-text-3">Already tracked by {a.trackedBy.join(", ")}.</span>}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </fieldset>
      ))}

      {pick && (
        <div className="grid gap-3 rounded-lg border border-border bg-surface-2/50 p-4 sm:grid-cols-2">
          {unlinkedClients.length > 0 && (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="onb-target">Add it to</Label>
              <Select id="onb-target" name="target" value={target} onChange={(e) => setTarget(e.target.value)} className="sm:w-80">
                <option value="new">A new client</option>
                {unlinkedClients.map((c) => <option key={c.id} value={c.id}>{c.name} (existing)</option>)}
              </Select>
            </div>
          )}
          {target === "new" && (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="onb-name">Client name</Label>
              <Input
                id="onb-name"
                name="name"
                required
                maxLength={120}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setNameEdited(true);
                }}
                className="sm:w-80"
                aria-describedby="onb-name-hint"
              />
              <p id="onb-name-hint" className="text-xs text-text-3">From the account name. Change it to what your team calls this client.</p>
            </div>
          )}
          {pick.login.platform === "GOOGLE_ADS" && (
            <fieldset className="flex flex-wrap gap-x-6 gap-y-2 text-sm sm:col-span-2">
              <legend className="mb-1 text-xs font-medium text-text-2">Track from this account</legend>
              <label className="flex items-center gap-2"><input type="checkbox" name="ads" defaultChecked className="h-4 w-4 accent-[var(--brand)]" /> {PLATFORM_LABEL.GOOGLE_ADS} campaigns</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="lsa" className="h-4 w-4 accent-[var(--brand)]" /> {PLATFORM_LABEL.GOOGLE_LSA}</label>
            </fieldset>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || !pick || (target === "new" && !name.trim())}>
          {pending ? "Setting up…" : target === "new" ? "Create client" : "Link account"}
        </Button>
        {state?.error && <p className="text-sm text-critical-ink" role="alert">{state.error}</p>}
      </div>
      <p className="text-xs text-text-3">About 13 months of history imports in the background. You can link more accounts to this client later.</p>
    </form>
  );
}

/** Step 3: the monthly budget, with last month's spend offered as a starting point. */
export function BudgetForm({ clientId, currency, monthLabel, suggestion }: { clientId: string; currency: string; monthLabel: string; suggestion: { amount: string; note: string } | null }) {
  const [state, action, pending] = useActionState(saveFirstBudgetAction.bind(null, clientId), undefined);
  const form = useFormSubmit(action);
  const [amount, setAmount] = useState(suggestion?.amount ?? "");
  const [touched, setTouched] = useState(false);
  // The suggestion can arrive while the first sync runs; use it unless the user has typed.
  useEffect(() => {
    if (suggestion && !touched) setAmount(suggestion.amount);
  }, [suggestion, touched]);
  return (
    <form {...form} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="onb-amount">Monthly budget ({currency})</Label>
        <Input
          id="onb-amount"
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          placeholder="e.g. 2500"
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
            setTouched(true);
          }}
          className="sm:w-56"
          aria-describedby="onb-amount-hint"
        />
        <p id="onb-amount-hint" className="text-xs text-text-3">
          {suggestion ? suggestion.note : "No spend from last month yet to suggest a figure."} Starts with {monthLabel} and repeats each month. Fine-tune it on the client&apos;s Budgets tab.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || !amount.trim()}>{pending ? "Saving…" : "Save budget"}</Button>
        {state?.error && <p className="text-sm text-critical-ink" role="alert">{state.error}</p>}
      </div>
    </form>
  );
}
