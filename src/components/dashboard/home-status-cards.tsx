import Link from "next/link";
import { STATUS_TONES } from "@/components/ui/status-label";
import { cn } from "@/components/ui/cn";
import type { StatusCounts } from "@/lib/client-status";

/**
 * Home's three summary cards: Clients, Need attention, On track. Clients that
 * can't be judged yet (setup needed, data unavailable) are never folded into
 * On track; the Clients card says how many there are and links to them.
 */
export function HomeStatusCards({ counts, critical, mine = false }: { counts: StatusCounts; critical: number; mine?: boolean }) {
  const notJudged = [
    counts.setup ? { n: counts.setup, label: "setup needed", href: "/clients?filter=setup" } : null,
    counts.unavailable ? { n: counts.unavailable, label: "data unavailable", href: "/clients?filter=unavailable" } : null,
  ].filter((x) => !!x);
  const cards = [
    {
      key: "clients",
      label: mine ? "Your clients" : "Clients",
      value: counts.total,
      href: "/clients",
      sub: notJudged.length ? notJudged.map((x) => `${x.n} ${x.label}`).join(" · ") : "All set up",
      subTone: notJudged.length ? STATUS_TONES.setup.ink : "text-text-3",
      Icon: notJudged.length ? STATUS_TONES.setup.icon : null,
    },
    {
      key: "attention",
      label: "Need attention",
      value: counts.attention,
      href: "/clients?filter=attention",
      sub: counts.attention ? (critical ? `${critical} critical` : "None critical") : "None right now",
      subTone: critical ? STATUS_TONES.attention.ink : "text-text-3",
      Icon: counts.attention ? STATUS_TONES.attention.icon : null,
    },
    {
      key: "ok",
      label: "On track",
      value: counts.on_track,
      href: "/clients?filter=on_track",
      sub: `of ${counts.total} client${counts.total === 1 ? "" : "s"}`,
      subTone: "text-text-3",
      Icon: counts.on_track ? STATUS_TONES.ok.icon : null,
    },
  ];
  return (
    <section aria-label="Client status" className="grid grid-cols-3 gap-2 sm:gap-4">
      {cards.map((c) => (
        <Link
          key={c.key}
          href={c.href}
          className="card-frame flex min-h-11 min-w-0 flex-col gap-0.5 px-3 py-3 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring sm:px-5 sm:py-4"
        >
          <span className="type-small leading-tight font-medium text-text-2">{c.label}</span>
          <span className={cn("text-2xl font-semibold tracking-tight tabular sm:text-3xl", c.key === "attention" && c.value > 0 && "text-critical-ink")}>{c.value}</span>
          <span className={cn("flex min-w-0 items-start gap-1 text-xs", c.subTone)}>
            {c.Icon && <c.Icon className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />}
            <span className="min-w-0">{c.sub}</span>
          </span>
        </Link>
      ))}
    </section>
  );
}
