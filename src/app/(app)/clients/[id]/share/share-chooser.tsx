"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CalendarClock, Download, Link2, Mail, UserPlus } from "lucide-react";
import { SHARE_OPTIONS, shareOptionFrom, type ShareOption } from "@/lib/share-options";
import { cn } from "@/components/ui/cn";

const META: Record<ShareOption, { title: string; Icon: typeof Link2; hash: string }> = {
  link: { title: "Copy a report link", Icon: Link2, hash: "links" },
  email: { title: "Send by email", Icon: Mail, hash: "email" },
  schedule: { title: "Schedule reports", Icon: CalendarClock, hash: "schedule" },
  portal: { title: "Invite to client portal", Icon: UserPlus, hash: "portal" },
  download: { title: "Download", Icon: Download, hash: "download" },
};

/**
 * The ways to share (brief section 22) and Download. Only the chosen option's fields
 * show. Old links (#links, #schedule, #portal) open their option, and the
 * choice is kept in the URL hash so it survives a refresh.
 */
export function ShareChooser({ status, panels, initial }: { status: Record<ShareOption, string>; panels: Record<ShareOption, ReactNode>; initial?: string }) {
  const [chosen, setChosen] = useState<ShareOption | null>(shareOptionFrom(initial));
  useEffect(() => {
    const fromHash = () => {
      const o = shareOptionFrom(window.location.hash);
      if (o) setChosen(o);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  const choose = (o: ShareOption) => {
    setChosen(o);
    window.history.replaceState(null, "", `#${META[o].hash}`);
  };
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2 lg:grid-cols-5" role="group" aria-label="How to share">
        {SHARE_OPTIONS.map((o) => {
          const { title, Icon } = META[o];
          const on = chosen === o;
          return (
            <button
              key={o}
              type="button"
              aria-expanded={on}
              aria-controls={`share-${o}`}
              onClick={() => choose(o)}
              className={cn(
                "flex min-h-11 cursor-pointer flex-col items-start gap-0.5 rounded-xl border px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                on ? "border-brand bg-surface ring-1 ring-brand" : "border-border bg-surface hover:bg-surface-2",
              )}
            >
              <span className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4 text-text-2" aria-hidden /> {title}</span>
              <span className="type-small text-text-3">{status[o]}</span>
            </button>
          );
        })}
      </div>
      {SHARE_OPTIONS.map((o) => (
        <div key={o} id={`share-${o}`} hidden={chosen !== o} className="flex flex-col gap-5">
          {panels[o]}
        </div>
      ))}
    </div>
  );
}
