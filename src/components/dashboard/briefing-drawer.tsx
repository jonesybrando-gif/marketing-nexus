"use client";

import { useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DrawerPanel } from "@/components/ui/drawer";
import { cn } from "@/components/ui/cn";
import type { BriefingView } from "@/server/briefing";
import { BriefingCard } from "./briefing-card";

/**
 * Client Overview's "Daily briefing" (formerly on Home): a secondary button in
 * the page header that opens the existing briefing in a drawer. AI writes a
 * briefing only when someone clicks Generate (never automatically); the
 * latest one is kept here so closing and reopening the drawer shows it.
 */
export function BriefingDrawer({ initial, defaultOpen = false, hideButton = false, ...props }: { initial: BriefingView | null; today: string; aiReady: boolean; clientLinks: Record<string, string>; admin?: boolean; defaultOpen?: boolean; hideButton?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [latest, setLatest] = useState(initial);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={button} type="button" hidden={hideButton} onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} className={cn(buttonVariants({ variant: "outline" }), "min-h-11 md:min-h-9")}>
        <Sparkles className="h-4 w-4 text-ai" aria-hidden />
        Daily briefing
      </button>
      <DrawerPanel open={open} onClose={() => setOpen(false)} title="Daily briefing" opener={button} size="lg">
        <BriefingCard {...props} initial={latest} variant="drawer" onChange={setLatest} />
      </DrawerPanel>
    </>
  );
}
