import { clientAttention, portfolioResults } from "@/server/portfolio";
import { attentionTier } from "@/lib/portfolio";
import { CLIENT_STATUS_LABEL, CLIENT_STATUS_TONE, clientStatusFromPacing } from "@/lib/client-status";
import { StatusLabel } from "@/components/ui/status-label";
import type { ClientReportHead } from "@/server/client-report";

/**
 * The client's overall status in the header (Needs attention, On track, Setup
 * needed, Data unavailable): the same rule and reasons as Home and Clients.
 * Streams in after the header; shows nothing if the figures can't load.
 */
export async function ClientStatusBadge({ pacing, today }: { pacing: ClientReportHead["pacing"]; today: string }) {
  const reasons = await portfolioResults({ id: pacing.client.id }, today)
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
