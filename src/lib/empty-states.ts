// The seven kinds of "nothing to show" (brief section 25), each with a
// default sentence and action label. Pure, so tests can check that missing
// data is never worded as good performance and every kind has one action.

export type EmptyKind = "not-configured" | "not-connected" | "syncing" | "no-activity" | "connection-failed" | "insufficient-data" | "unavailable";

export interface EmptyCopy {
  /** One short sentence. */
  message: string;
  /** The usual next action's label (1 to 3 words); null when there is nothing to do but wait. */
  action: string | null;
  /** Status tone for the icon: setup, warning or unavailable. Never "ok". */
  tone: "setup" | "warning" | "unavailable" | "info";
}

export const EMPTY_COPY: Record<EmptyKind, EmptyCopy> = {
  "not-configured": { message: "This hasn't been set up yet.", action: "Set up", tone: "setup" },
  "not-connected": { message: "No account is connected yet.", action: "Connect account", tone: "setup" },
  syncing: { message: "Data is syncing. It usually appears within a few minutes.", action: null, tone: "info" },
  "no-activity": { message: "No activity in this date range.", action: "Change dates", tone: "unavailable" },
  "connection-failed": { message: "The connection stopped working, so this data isn't updating.", action: "Reconnect", tone: "warning" },
  "insufficient-data": { message: "There isn't enough data yet to show this.", action: null, tone: "unavailable" },
  unavailable: { message: "This is temporarily unavailable. Try again later.", action: null, tone: "unavailable" },
};

export const EMPTY_KINDS = Object.keys(EMPTY_COPY) as EmptyKind[];
