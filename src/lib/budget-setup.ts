// How far a client's budgets for the month are set up, for the Budgets tab's
// empty and partial states (brief: client refinement, section 4). Pure and
// read-only: it looks at the pacing engine's rows and never changes a figure.

export interface BudgetRowLite {
  budgetMinor: number | null;
  spendMinor: number | null;
  asOf: string | null;
}

export interface PacingRowLite {
  key: string;
  level: "CLIENT" | "ACCOUNT" | "CAMPAIGNS" | "UNBUDGETED";
  accounts: { id: string }[];
  result: unknown | null;
}

export interface BudgetSetup {
  /** none: no budget this month; partial: some ad accounts have none; full: every account is under a budget. */
  state: "none" | "partial" | "full";
  /** Ad accounts with spend outside every budget this month (none of their campaigns budgeted either). */
  unbudgetedAccountIds: string[];
  /** This month's ad spend across the rows (synced spend), or null when no row has spend data. */
  spendMinor: number | null;
  /** Latest day of spend counted. */
  asOf: string | null;
}

export function budgetSetupState(rows: BudgetRowLite[], pacingRows: PacingRowLite[]): BudgetSetup {
  const budgeted = rows.some((r) => r.budgetMinor !== null) || pacingRows.some((r) => r.level !== "UNBUDGETED" && r.result !== null);
  // "unbudgeted:<accountId>" rows: an account outside every budget. ("unbudgeted-campaigns:" rows are
  // accounts budgeted campaign by campaign, which are set up; their other spend is shown in the table.)
  const unbudgetedAccountIds = [...new Set(pacingRows.filter((r) => r.level === "UNBUDGETED" && r.key.startsWith("unbudgeted:")).flatMap((r) => r.accounts.map((a) => a.id)))];
  const known = rows.filter((r) => r.spendMinor !== null);
  const asOfs = rows.map((r) => r.asOf).filter((d): d is string => !!d).sort();
  return {
    state: !budgeted ? "none" : unbudgetedAccountIds.length ? "partial" : "full",
    unbudgetedAccountIds,
    spendMinor: known.length ? known.reduce((s, r) => s + r.spendMinor!, 0) : null,
    asOf: asOfs.at(-1) ?? null,
  };
}
