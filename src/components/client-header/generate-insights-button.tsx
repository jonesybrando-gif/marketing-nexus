"use client";

import { useActionState, useEffect } from "react";
import { toast } from "@/components/ui/toast";
import { Sparkles } from "lucide-react";
import { generateSuggestionsAction } from "@/server/ai/actions";
import { useFormSubmit } from "@/components/use-form-submit";
import { Button } from "@/components/ui/button";

/**
 * The client header's primary action on Insights before anything has been
 * generated: the existing "Generate suggestions" action (same permission
 * check, same date range, one request per click), labelled for the header.
 */
export function GenerateInsightsButton({ clientId, query }: { clientId: string; query: Record<string, string | undefined> }) {
  const [state, action, pending] = useActionState(generateSuggestionsAction.bind(null, clientId), undefined);
  const form = useFormSubmit(action);
  // Errors (e.g. AI unavailable) as a toast: the header has no room for a message under the button.
  useEffect(() => { if (state?.error) toast(state.error); }, [state]);
  return (
    <form {...form} className="flex items-center gap-2">
      {(["range", "compare", "from", "to"] as const).map((k) => query[k] && <input key={k} type="hidden" name={k} value={query[k]} />)}
      <Button type="submit" disabled={pending} className="max-md:min-h-11">
        <Sparkles className="h-4 w-4" aria-hidden /> {pending ? "Generating…" : "Generate insights"}
      </Button>
      {state?.ok && <span className="sr-only" role="status">{state.ok}</span>}
    </form>
  );
}
