"use client";

import { useActionState } from "react";
import { Sparkles } from "lucide-react";
import { generateSuggestionsAction } from "@/server/ai/actions";
import { useFormSubmit } from "@/components/use-form-submit";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";

/**
 * Asks the AI to review this client's data (one request, only when clicked).
 * `prominent`: the Insights tab's one primary action while there is no review yet.
 */
export function GenerateSuggestionsButton({ clientId, query, hasExisting, prominent = false }: { clientId: string; query: Record<string, string | undefined>; hasExisting: boolean; prominent?: boolean }) {
  const [state, action, pending] = useActionState(generateSuggestionsAction.bind(null, clientId), undefined);
  const form = useFormSubmit(action);
  return (
    <form {...form} className={cn("flex flex-col gap-1", prominent ? "items-center" : "items-end")}>
      {(["range", "compare", "from", "to"] as const).map((k) => query[k] && <input key={k} type="hidden" name={k} value={query[k]} />)}
      <Button type="submit" variant={prominent ? "default" : "outline"} size={prominent ? "default" : "sm"} disabled={pending} className={cn(prominent ? "min-h-11" : "max-md:min-h-11")}>
        <Sparkles className="h-3.5 w-3.5" aria-hidden /> {pending ? "Analysing… (up to a minute)" : hasExisting ? "Refresh insights" : "Generate insights"}
      </Button>
      {state?.error && <p className={cn("max-w-80 text-xs text-critical-ink", prominent ? "text-center" : "text-right")} role="alert">{state.error}</p>}
      {state?.ok && <p className="sr-only" role="status">{state.ok}</p>}
    </form>
  );
}
