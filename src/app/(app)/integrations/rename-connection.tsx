"use client";

import { useActionState } from "react";
import { renameConnection } from "./actions";
import { useFormSubmit } from "@/components/use-form-submit";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

/** Folded "Rename" form for one login. */
export function RenameConnection({ connectionId, label }: { connectionId: string; label: string }) {
  const [state, action, pending] = useActionState(renameConnection.bind(null, connectionId), undefined);
  const form = useFormSubmit(action, state?.ok && state);
  return (
    <details className="mt-2 text-xs">
      <summary className="cursor-pointer font-medium text-text-2">Rename</summary>
      <form {...form} className="mt-2 flex flex-col gap-2">
        <Label htmlFor={`rename-${connectionId}`}>Name for this login</Label>
        <Input key={label} id={`rename-${connectionId}`} name="label" defaultValue={label} maxLength={80} required />
        <div className="flex items-center gap-2">
          <Button type="submit" size="sm" disabled={pending}>{pending ? "Saving…" : "Save name"}</Button>
          {state?.ok && <span className="text-good-ink" role="status">{state.ok}</span>}
          {state?.errors?.map((e) => <span key={e} className="text-critical-ink" role="alert">{e}</span>)}
        </div>
      </form>
    </details>
  );
}
