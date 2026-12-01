import { clientAttention, portfolioResults, portfolioResultsFor } from "@/server/portfolio";
import type { DateRange } from "@/lib/date-ranges";
import { attentionTier } from "@/lib/portfolio";
import { CLIENT_STATUS_LABEL, CLIENT_STATUS_TONE, clientStatusFromPacing } from "@/lib/client-status";
import { StatusLabel } from "@/components/ui/status-label";
import type { ClientReportHead } from "@/server/client-report";

/**
 * The client's overall status in the header (Needs attention, On track, Setup
 * needed, Data unavailable): the same rule and reasons as Home and Clients.
 * Streams in after the header; shows nothing if the figures can't load.
 * On the client's own page pass the page's range and comparison, so the badge's
 * "Results down 40%" is worked out from the same figures as the tiles below it
 * (Home and Clients use the rolling 30 days).
 */
export async function ClientStatusBadge({ pacing, today, range, cmpRange }: { pacing: ClientReportHead["pacing"]; today: string; range?: DateRange; cmpRange?: DateRange | null }) {
  const results = range && cmpRange ? portfolioResultsFor({ id: pacing.client.id }, range, cmpRange) : portfolioResults({ id: pacing.client.id }, today);
  const reasons = await results
    .then((r) => clientAttention([pacing], r))
    .then((m) => m.get(pacing.client.id) ?? [])
    .catch(() => null);
  if (reasons === null) return null;
  const s = clientStatusFromPacing(pacing, reasons);
  const tone = s.status === "attention" && attentionTier(reasons) === "watch" ? "warning" : CLIENT_STATUS_TONE[s.status];
  return (
    <StatusLabel tone={tone} variant="soft" detail={[CLIENT_STATUS_LABEL[s.status], ...reasons.map((r) => r.label), ...(reasons.length || !s.issue ? [] : [s.issue])].join(" · ")}>
      {/* Phones: the icon only, so the client's name keeps the room; the words stay for screen readers and on hover. */}
      <span className="max-sm:sr-only">{CLIENT_STATUS_LABEL[s.status]}</span>
    </StatusLabel>
  );
}
