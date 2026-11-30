import Link from "next/link";
import { STATUS_TONES, type StatusTone } from "@/components/ui/status-label";
import { cn } from "@/components/ui/cn";
import type { StatusCounts } from "@/lib/client-status";

export interface HomeStatusCard {
  key: "clients" | "attention" | "on_track" | "setup" | "unavailable";
  label: string;
  value: number;
  href: string;
  sub: string;
  tone: StatusTone | null;
}

/**
 * The cards Home shows, in order. Every client is in exactly one of Need
 * attention, On track, Setup needed or Data unavailable, so the cards add up to
 * the Clients total. Setup needed always shows; Data unavailable only when some
 * client has it. Incomplete setup or missing data is never counted as On track.
 * Pure, so it is unit-tested.
 */
export function homeStatusCards(counts: StatusCounts, critical: number, mine = false): HomeStatusCard[] {
  const of = `of ${counts.total}`;
  const cards: HomeStatusCard[] = [
    { key: "clients", label: mine ? "Your clients" : "Clients", value: counts.total, href: "/clients", sub: "All clients", tone: null },
    {
      key: "attention",
      label: "Need attention",
      value: counts.attention,
      href: "/clients?filter=attention",
      sub: counts.attention ? (critical ? `${critical} critical` : "None critical") : "None right now",
      tone: counts.attention ? (critical ? "attention" : "warning") : null,
    },
    { key: "on_track", label: "On track", value: counts.on_track, href: "/clients?filter=on_track", sub: of, tone: counts.on_track ? "ok" : null },
    { key: "setup", label: "Setup needed", value: counts.setup, href: "/clients?filter=setup", sub: of, tone: counts.setup ? "setup" : null },
  ];
  if (counts.unavailable) cards.push({ key: "unavailable", label: "Data unavailable", value: counts.unavailable, href: "/clients?filter=unavailable", sub: of, tone: "unavailable" });
  return cards;
}

/** Home's status cards: large numbers, each linking to the matching filtered client list. */
export function HomeStatusCards({ counts, critical, mine = false }: { counts: StatusCounts; critical: number; mine?: boolean }) {
  const cards = homeStatusCards(counts, critical, mine);
  return (
    <section aria-label="Client status" className={cn("grid grid-cols-2 gap-2 sm:gap-4", cards.length > 4 ? "sm:grid-cols-3 lg:grid-cols-5" : "sm:grid-cols-4")}>
      {cards.map((c) => {
        const t = c.tone ? STATUS_TONES[c.tone] : null;
        return (
          <Link
            key={c.key}
            href={c.href}
            className={cn(
              "card-frame row-link flex min-h-11 min-w-0 items-center gap-x-3 gap-y-0.5 px-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring sm:flex-col sm:items-start sm:px-5 sm:py-4",
              c.key === "clients" && cards.length % 2 === 1 && "max-sm:col-span-2",
            )}
          >
            <span className={cn("type-kpi tabular leading-none", c.key === "attention" && c.value > 0 && "text-critical-ink")}>{c.value}</span>
            <span className="flex min-w-0 flex-col">
              <span className="type-small leading-tight font-semibold text-text">{c.label}</span>
              <span className={cn("flex min-w-0 items-start gap-1 text-xs", t && c.key === "attention" ? t.ink : "text-text-3")}>
                {t && <t.icon className={cn("mt-px h-3.5 w-3.5 shrink-0", t.ink)} aria-hidden />}
                <span className="min-w-0">{c.sub}</span>
              </span>
            </span>
          </Link>
        );
      })}
    </section>
  );
}
