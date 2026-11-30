"use client";

import { useState, useTransition } from "react";
import { X } from "lucide-react";
import { setAlertDue, setAlertOwner } from "../alerts/actions";
import { setOpportunityDue, setOpportunityOwner } from "./actions";
import { Input, Select } from "@/components/ui/input";

export type ActionTarget = { kind: "alert"; ids: string[] } | { kind: "opportunity"; clientId: string; title: string };

/**
 * Owner and optional due date for one Action Center item. Saves on change.
 * Changing either never changes the item's status.
 */
export function OwnerDueControl({
  target,
  ownerId,
  mixedOwners = false,
  due,
  options,
  label,
}: {
  target: ActionTarget;
  /** The effective owner (stored, else the client's primary manager). */
  ownerId: string | null;
  mixedOwners?: boolean;
  due: string | null;
  options: [string, string][];
  /** What the controls are for, for screen readers ("Overspending, ABC Plumbing"). */
  label: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<void>) =>
    start(async () => {
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't save.");
      }
    });
  const saveOwner = (v: string) => run(() => (target.kind === "alert" ? setAlertOwner(target.ids, v || null) : setOpportunityOwner(target.clientId, target.title, v || null)));
  const saveDue = (v: string) => run(() => (target.kind === "alert" ? setAlertDue(target.ids, v) : setOpportunityDue(target.clientId, target.title, v)));
  const known = ownerId && !options.some(([id]) => id === ownerId) ? [[ownerId, "Current owner"] as [string, string]] : [];
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <label className="flex items-center gap-1.5 text-text-3">
        Owner
        <Select
          aria-label={`Owner for ${label}`}
          value={mixedOwners ? "__mixed" : ownerId ?? ""}
          disabled={pending}
          onChange={(e) => e.target.value !== "__mixed" && saveOwner(e.target.value)}
          className="h-8 w-auto max-w-[180px] text-xs text-text"
        >
          {mixedOwners && <option value="__mixed" disabled>Mixed owners</option>}
          {!ownerId && !mixedOwners && <option value="">No owner</option>}
          {[...known, ...options].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </Select>
      </label>
      <label className="flex items-center gap-1.5 text-text-3">
        Due
        <Input
          type="date"
          aria-label={`Due date for ${label}`}
          value={due ?? ""}
          disabled={pending}
          onChange={(e) => saveDue(e.target.value)}
          className="h-8 w-auto text-xs text-text"
        />
      </label>
      {due && (
        <button type="button" onClick={() => saveDue("")} disabled={pending} className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md px-2 text-text-3 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring" aria-label={`Clear due date for ${label}`}>
          <X className="h-3.5 w-3.5" aria-hidden /> Clear
        </button>
      )}
      {pending && <span className="text-text-3" role="status">Saving…</span>}
      {error && <span className="text-critical-ink" role="alert">{error}</span>}
    </div>
  );
}
