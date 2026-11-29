/** Cookie remembering the Clients page layout, so the server renders the chosen one with no flash. */
export const CLIENTS_VIEW_COOKIE = "mn_clients_layout";

export type DirectoryLayout = "grid" | "list";

/** List (the table) unless the person chose the card view, which the cookie remembers. */
export const parseLayout = (v: string | undefined): DirectoryLayout => (v === "grid" ? "grid" : "list");

export type StatusFilter = "all" | "attention" | "on_track" | "setup" | "unavailable";
export type BudgetFilter = "" | "over" | "under" | "nobudget";

/**
 * ?filter= on /clients: the status quick filters (attention, on_track, setup,
 * unavailable) and the older budget filters (over, under, nobudget), so links
 * from Home and bookmarks keep working.
 */
export function parseDirectoryFilter(v: string | undefined): { status: StatusFilter; budget: BudgetFilter } {
  const k = (v ?? "").toLowerCase().replace(/[-\s]/g, "_");
  if (k === "attention" || k === "needs_attention") return { status: "attention", budget: "" };
  if (k === "on_track" || k === "ontrack" || k === "ok") return { status: "on_track", budget: "" };
  if (k === "setup" || k === "setup_needed") return { status: "setup", budget: "" };
  if (k === "unavailable" || k === "data_unavailable") return { status: "unavailable", budget: "" };
  if (k === "over" || k === "under" || k === "nobudget") return { status: "all", budget: k };
  return { status: "all", budget: "" };
}
