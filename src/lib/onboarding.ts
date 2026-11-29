// Guided first-client setup (/onboarding). The current step is worked out from
// real records every time (logins, clients, linked accounts, budgets, sync
// runs), so refreshing or coming back later never loses progress. Pure: the
// server loads the facts (src/server/onboarding.ts).

import { isInProgress, isSettled, type ConnectionState } from "./connection-state";

export const ONBOARDING_STEPS = [
  { key: "connect", title: "Connect an ad platform" },
  { key: "account", title: "Pick the client's ad account" },
  { key: "budget", title: "Set a monthly budget" },
  { key: "sync", title: "First sync" },
  { key: "insight", title: "First insight" },
  { key: "report", title: "Preview the report" },
] as const;

export type OnboardingStepKey = (typeof ONBOARDING_STEPS)[number]["key"];
export type OnboardingStepStatus = "done" | "current" | "todo" | "skipped";

export interface OnboardingFacts {
  /** Agency logins that can list accounts right now (status ACTIVE). */
  activeLogins: number;
  /** Logins that exist but need reconnecting. */
  loginsNeedingAttention: number;
  /**
   * The onboarding client: the oldest live client with a real (non-demo) ad
   * account linked through a login. Null until one exists.
   */
  client: null | {
    id: string;
    hasBudget: boolean;
    /** "Skip for now" was chosen for this client's budget. */
    budgetSkipped: boolean;
    /** Combined state of its linked accounts (worst wins). */
    syncState: ConnectionState;
  };
}

export interface OnboardingProgress {
  current: OnboardingStepKey;
  steps: { key: OnboardingStepKey; title: string; status: OnboardingStepStatus }[];
  /** Every required step is done: the last two are open to look at. */
  finished: boolean;
}

export function deriveOnboarding(f: OnboardingFacts): OnboardingProgress {
  const c = f.client;
  const status: Record<OnboardingStepKey, OnboardingStepStatus> = { connect: "todo", account: "todo", budget: "todo", sync: "todo", insight: "todo", report: "todo" };
  let current: OnboardingStepKey;
  // A linked account means a login was connected, even if it later needs reconnecting.
  if (!c && f.activeLogins === 0) {
    current = "connect";
  } else if (!c) {
    status.connect = "done";
    current = "account";
  } else {
    status.connect = "done";
    status.account = "done";
    status.budget = c.hasBudget ? "done" : c.budgetSkipped ? "skipped" : "todo";
    const synced = isSettled(c.syncState);
    if (status.budget === "todo") current = "budget";
    else if (!synced) current = "sync";
    else current = "insight";
    if (synced) {
      status.sync = "done";
      // Both are views of the synced data; neither has to be "completed".
      status.insight = "current";
      status.report = "current";
    }
  }
  if (status[current] === "todo") status[current] = "current";
  return {
    current,
    steps: ONBOARDING_STEPS.map((s) => ({ key: s.key, title: s.title, status: status[s.key] })),
    finished: current === "insight",
  };
}

/** Worst state of a client's linked accounts, so one failing account isn't hidden by a healthy one. */
export function combinedAccountState(states: ConnectionState[]): ConnectionState {
  if (states.length === 0) return "not_connected";
  const order: ConnectionState[] = ["needs_attention", "syncing", "connecting", "connected_with_data", "connected_without_data"];
  for (const s of order) if (states.includes(s)) return s;
  return states[0];
}

/** Whether the sync step should keep polling for news. */
export function shouldPoll(state: ConnectionState): boolean {
  return isInProgress(state);
}

/**
 * Suggested monthly budget from last month's spend (minor units), rounded up to
 * the next 50 in major units so it reads as a budget, not a receipt. Null when
 * there was no spend to go on.
 */
export function suggestedBudgetMinor(lastMonthSpendMinor: number | null): number | null {
  if (!lastMonthSpendMinor || lastMonthSpendMinor <= 0) return null;
  const step = 50 * 100;
  return Math.ceil(lastMonthSpendMinor / step) * step;
}

/** Default client name from an ad account name: trimmed, with the platform's own suffixes left alone. */
export function clientNameFromAccount(name: string): string {
  return name.trim().replace(/\s+/g, " ").slice(0, 120);
}

/**
 * The six steps grouped into three milestones (brief section 18): Connect the
 * first account; Configure the client and its budget; Discover the first
 * performance overview. Same steps and order, so progress and resuming are
 * unchanged.
 */
export const ONBOARDING_MILESTONES = [
  { key: "connect", title: "Connect", steps: ["connect"] },
  { key: "configure", title: "Configure", steps: ["account", "budget"] },
  { key: "discover", title: "Discover", steps: ["sync", "insight", "report"] },
] as const satisfies readonly { key: string; title: string; steps: readonly OnboardingStepKey[] }[];

export type OnboardingMilestoneKey = (typeof ONBOARDING_MILESTONES)[number]["key"];

export interface OnboardingMilestone {
  key: OnboardingMilestoneKey;
  title: string;
  /** done: every step done or skipped; current: holds the current step (or is open to look at); todo: not reached. */
  status: "done" | "current" | "todo";
  steps: OnboardingProgress["steps"];
}

export function onboardingMilestones(p: OnboardingProgress): OnboardingMilestone[] {
  return ONBOARDING_MILESTONES.map((m) => {
    const steps = p.steps.filter((s) => (m.steps as readonly string[]).includes(s.key));
    const holdsCurrent = (m.steps as readonly string[]).includes(p.current);
    const settled = steps.every((s) => s.status === "done" || s.status === "skipped");
    const status = holdsCurrent ? "current" : settled ? "done" : steps.some((s) => s.status !== "todo") ? "current" : "todo";
    return { key: m.key, title: m.title, status, steps };
  });
}

/** The milestone holding a step, and the step's place in it ("Configure · 2 of 2"). */
export function milestoneOf(step: OnboardingStepKey): { title: string; index: number; count: number } {
  const m = ONBOARDING_MILESTONES.find((x) => (x.steps as readonly string[]).includes(step))!;
  return { title: m.title, index: (m.steps as readonly string[]).indexOf(step) + 1, count: m.steps.length };
}
