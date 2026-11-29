import { Disclosure } from "@/components/ui/disclosure";
import { cn } from "@/components/ui/cn";

import { AI_UNAVAILABLE, AI_UNAVAILABLE_DETAIL } from "@/lib/ai-status";

/**
 * "AI insights are currently unavailable." plus, for agency admins only, a
 * small expandable technical detail. Never mentions keys or server settings
 * to managers or clients.
 *
 * Props
 * - admin: true for agency admins (shows "Technical details").
 * - note: optional short sentence after the message ("Earlier reviews are shown below.").
 * - detail: optional technical reason for admins (e.g. the stored error); defaults to the missing-key note.
 * - align: "start" (default) or "center" (inside an empty card).
 */
export function AiUnavailable({ admin, note, detail, align = "start", className }: { admin: boolean; note?: string; detail?: string; align?: "start" | "center"; className?: string }) {
  return (
    <div role="status" className={cn("text-sm text-text-2", align === "center" && "flex flex-col items-center text-center", className)}>
      <p>
        {AI_UNAVAILABLE}
        {note ? ` ${note}` : ""}
      </p>
      {admin && (
        <Disclosure summary="Technical details" className="mt-1">
          <p className="max-w-prose text-xs text-text-3">{detail ?? AI_UNAVAILABLE_DETAIL}</p>
        </Disclosure>
      )}
    </div>
  );
}
