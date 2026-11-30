"use client";

import { useActionState, useEffect, useState } from "react";
import { createBudget, deleteBudget, reviseBudget, setBudgetRepeats, type FormState } from "./actions";
import { isWholeMonth } from "@/lib/budget-rollover";
import { addDays, monthBounds } from "@/lib/pacing/dates";
import { Disclosure } from "@/components/ui/disclosure";
import { InfoTip } from "@/components/ui/info-tip";
import { Button } from "@/components/ui/button";
import { ConfirmForm } from "@/components/ui/confirm-dialog";
import { Input, Label, Select } from "@/components/ui/input";
import { useFormSubmit } from "@/components/use-form-submit";
import { useDrawerClose } from "@/components/ui/drawer";
import { toast } from "@/components/ui/toast";
import { cn } from "@/components/ui/cn";

function Messages({ state }: { state: FormState }) {
  if (!state) return null;
  return (
    <div role="status" className="text-sm">
      {state.ok && <p className="text-good-ink">{state.ok}</p>}
      {state.errors?.map((e) => <p key={e} className="text-critical-ink">{e}</p>)}
    </div>
  );
}

interface Target { id: string; label: string }

/** A whole calendar month as a period choice ("This month · November 2026"). */
function monthOption(start: string, label: string) {
  const { end } = monthBounds(start);
  const name = new Date(`${start}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  return { key: start.slice(0, 7), start, end, label: `${label} · ${name}` };
}

const COMBINED = "__combined__";

/**
 * Add a budget. The default form asks only for the account, the amount, the
 * period (this or next month) and whether it repeats; Advanced settings hold
 * a single-campaign budget, custom dates, daily distribution and weekend
 * weight, planned pauses and the forecast model. Every field and rule the
 * server checks (createBudget) is unchanged; Advanced opens by itself if the
 * browser flags one of its fields.
 */
export function NewBudgetForm({ clientId, accounts, campaigns, defaultStart, defaultEnd, defaultAccount, inPanel = false }: {
  clientId: string;
  accounts: Target[];
  campaigns: Target[];
  defaultStart: string;
  defaultEnd: string;
  /** The account to start on (e.g. the first one still without a budget); else the first account. */
  defaultAccount?: string;
  /** In a side panel (the client's Budgets tab): narrower layout, and once saved a toast and the panel closes. */
  inPanel?: boolean;
}) {
  const [state, action, pending] = useActionState(createBudget.bind(null, clientId), undefined);
  const form = useFormSubmit(action, state?.ok && state);
  const close = useDrawerClose();
  useEffect(() => {
    if (inPanel && state?.ok) {
      toast(state.ok);
      close();
    }
  }, [inPanel, state, close]);
  const [account, setAccount] = useState(defaultAccount && accounts.some((a) => a.id === defaultAccount) ? defaultAccount : accounts[0]?.id ?? COMBINED);
  const [campaignMode, setCampaignMode] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [distribution, setDistribution] = useState("EVEN");
  const [period, setPeriod] = useState({ start: defaultStart, end: defaultEnd });
  const months = [monthOption(defaultStart, "This month"), monthOption(addDays(defaultEnd, 1), "Next month")];
  const chosenMonth = months.find((m) => m.start === period.start && m.end === period.end);
  const wholeMonth = /^\d{4}-\d{2}-\d{2}$/.test(period.start) && /^\d{4}-\d{2}-\d{2}$/.test(period.end) && isWholeMonth(period.start, period.end);
  const scope = campaignMode ? "CAMPAIGN" : account === COMBINED ? "CLIENT" : "ACCOUNT";
  return (
    <form {...form} onInvalidCapture={() => setAdvanced(true)} className="flex flex-col gap-4">
      <input type="hidden" name="scope" value={scope} />
      {scope === "ACCOUNT" && <input type="hidden" name="target" value={account} />}
      <div className={cn("grid gap-4 sm:grid-cols-2", !inPanel && "lg:grid-cols-4")}>
        <div className={cn("flex flex-col gap-1.5", inPanel ? "sm:col-span-2" : "lg:col-span-2")}>
          <Label htmlFor="account">Advertising account</Label>
          <Select id="account" value={account} onChange={(e) => setAccount(e.target.value)} disabled={campaignMode} aria-describedby={campaignMode ? "account-note" : undefined}>
            {accounts.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            <option value={COMBINED}>All accounts combined</option>
          </Select>
          {campaignMode && <p id="account-note" className="text-xs text-text-3">Budgeting one campaign (see Advanced settings).</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="amount">Budget amount (USD)</Label>
          <Input id="amount" name="amount" inputMode="decimal" placeholder="5000" required />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="period">Budget period</Label>
          <Select
            id="period"
            value={chosenMonth?.key ?? "custom"}
            onChange={(e) => {
              const m = months.find((x) => x.key === e.target.value);
              if (m) setPeriod({ start: m.start, end: m.end });
              else setAdvanced(true);
            }}
          >
            {months.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            <option value="custom">Custom dates…</option>
          </Select>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-0">
          <input type="checkbox" name="repeatsMonthly" defaultChecked disabled={!wholeMonth} className="h-4 w-4 accent-[var(--brand)]" />
          Repeat every month
          <InfoTip label="About repeating budgets" text="On the 1st of each month we create next month's budget with the same amount and settings. You can change or stop it any time. Only budgets that cover a whole calendar month can repeat." />
        </label>
        {!wholeMonth && <p className="text-xs text-text-2">Only whole calendar months can repeat; this one ends on its end date.</p>}
      </div>

      <Disclosure summary="Advanced settings" hint={<span className="max-sm:hidden">Campaign, dates, distribution, pauses, forecast</span>} open={advanced} onOpenChange={setAdvanced}>
        <div className={cn("grid gap-4 rounded-lg border border-border p-4 sm:grid-cols-2", !inPanel && "lg:grid-cols-4")}>
          <div className={cn("flex flex-col gap-1.5 sm:col-span-2", !inPanel && "lg:col-span-4")}>
            <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-0">
              <input type="checkbox" checked={campaignMode} onChange={(e) => setCampaignMode(e.target.checked)} disabled={campaigns.length === 0} className="h-4 w-4 accent-[var(--brand)]" />
              Budget a single campaign
              <InfoTip label="About budget levels" text="Use a combined budget to pace all platforms together, account budgets per platform, or campaign budgets. Budgets at a lower level beneath a higher one are treated as sub-allocations and are not double-counted." />
            </label>
            {campaignMode && (
              <div className="flex flex-col gap-1.5 lg:w-1/2">
                <Label htmlFor="target">Campaign</Label>
                <Select id="target" name="target" required>
                  {campaigns.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </Select>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="periodStart">Period start</Label>
            <Input id="periodStart" name="periodStart" type="date" value={period.start} onChange={(e) => setPeriod((p) => ({ ...p, start: e.target.value }))} required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="periodEnd">Period end</Label>
            <Input id="periodEnd" name="periodEnd" type="date" value={period.end} onChange={(e) => setPeriod((p) => ({ ...p, end: e.target.value }))} required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="distribution">Daily distribution</Label>
            <Select id="distribution" name="distribution" value={distribution} onChange={(e) => setDistribution(e.target.value)}>
              <option value="EVEN">Even across every day</option>
              <option value="BUSINESS_DAYS">Business days only (Mon–Fri)</option>
              <option value="WEEKEND_WEIGHTED">Weekend-weighted</option>
            </Select>
          </div>
          {distribution === "WEEKEND_WEIGHTED" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="weekendWeight">Weekend day weight (weekday = 1)</Label>
              <Input id="weekendWeight" name="weekendWeight" defaultValue="1.5" inputMode="decimal" />
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="forecastModel">Forecast model</Label>
            <Select id="forecastModel" name="forecastModel" defaultValue="STRAIGHT_LINE">
              <option value="STRAIGHT_LINE">Straight-line (month to date)</option>
              <option value="TRAILING_7_DAY">Recent trend (last 7 days)</option>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pauseStart">Planned pause from (optional)</Label>
            <Input id="pauseStart" name="pauseStart" type="date" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pauseEnd">Planned pause to</Label>
            <Input id="pauseEnd" name="pauseEnd" type="date" />
          </div>
        </div>
      </Disclosure>

      <div className="flex flex-wrap items-end gap-3">
        <Button type="submit" disabled={pending} className="min-h-11 md:min-h-9">{pending ? "Saving…" : "Add budget"}</Button>
        <Messages state={state} />
      </div>
    </form>
  );
}

export function ReviseBudgetForm({ clientId, budgetId, defaultDate, min, max }: { clientId: string; budgetId: string; defaultDate: string; min: string; max: string }) {
  const [state, action, pending] = useActionState(reviseBudget.bind(null, clientId), undefined);
  const form = useFormSubmit(action, state?.ok && state);
  return (
    <form {...form} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="budgetId" value={budgetId} />
      <div className="flex flex-col gap-1">
        <Label htmlFor={`amt-${budgetId}`}>New total budget</Label>
        <Input id={`amt-${budgetId}`} name="amount" inputMode="decimal" className="w-32" required />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`eff-${budgetId}`}>Effective from</Label>
        <Input id={`eff-${budgetId}`} name="effectiveDate" type="date" defaultValue={defaultDate} min={min} max={max} className="w-40" required />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`note-${budgetId}`}>Note</Label>
        <Input id={`note-${budgetId}`} name="note" placeholder="e.g. client approved increase" className="w-56" />
      </div>
      <Button type="submit" variant="outline" disabled={pending}>{pending ? "Saving…" : "Revise"}</Button>
      <Messages state={state} />
    </form>
  );
}

export function DeleteBudgetButton({ clientId, budgetId }: { clientId: string; budgetId: string }) {
  return (
    <ConfirmForm
      action={deleteBudget.bind(null, clientId)}
      confirm={{ title: "Delete this budget?", message: "It and its revision history are deleted. This cannot be undone.", confirmLabel: "Delete", tone: "destructive" }}
    >
      <input type="hidden" name="budgetId" value={budgetId} />
      <Button type="submit" variant="ghost" size="sm" className="text-critical-ink">Delete</Button>
    </ConfirmForm>
  );
}

/** "Repeats monthly" on a budget card, with a one-click toggle. */
export function RepeatToggle({ clientId, budgetId, repeats, wholeMonth }: { clientId: string; budgetId: string; repeats: boolean; wholeMonth: boolean }) {
  if (!wholeMonth) return <span className="text-xs text-text-2">One-off period (does not repeat)</span>;
  return (
    <form action={setBudgetRepeats.bind(null, clientId)} className="flex flex-wrap items-center gap-2 text-xs">
      <input type="hidden" name="budgetId" value={budgetId} />
      <input type="hidden" name="repeats" value={repeats ? "0" : "1"} />
      <span className={repeats ? "font-medium text-text" : "text-text-2"}>{repeats ? "Repeats monthly" : "Does not repeat"}</span>
      <Button type="submit" variant="ghost" size="sm">{repeats ? "Stop repeating" : "Repeat every month"}</Button>
    </form>
  );
}
