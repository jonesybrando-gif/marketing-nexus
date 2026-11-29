// Which setup checklist steps come first (brief section 18): the ones that
// lead to a client's first insight. Branding, team and sharing stay on the
// checklist but wait until those are done. Pure: the server works out "done".

export const CORE_SETUP_KEYS = ["client", "platform", "accounts", "budgets"] as const;

export interface ChecklistStep {
  key: string;
  done: boolean;
}

export function splitChecklist<T extends ChecklistStep>(steps: T[]): { core: T[]; later: T[]; coreDone: boolean; next: T | null } {
  const isCore = (s: T) => (CORE_SETUP_KEYS as readonly string[]).includes(s.key);
  const core = steps.filter(isCore);
  const later = steps.filter((s) => !isCore(s));
  const coreDone = core.every((s) => s.done);
  const next = core.find((s) => !s.done) ?? later.find((s) => !s.done) ?? null;
  return { core, later, coreDone, next };
}
