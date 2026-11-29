import Link from "next/link";
import type { ReactNode } from "react";
import { EMPTY_COPY, type EmptyKind } from "@/lib/empty-states";
import { STATUS_TONES } from "./status-label";
import { buttonVariants } from "./button";
import { cn } from "./cn";

/**
 * One explanation and one next action, instead of empty charts or zeros
 * (brief section 25). Use one EmptyState per section, not one per card.
 *
 * Props
 * - kind: not-configured | not-connected | syncing | no-activity | connection-failed |
 *   insufficient-data | unavailable. Sets the icon and the default sentence (lib/empty-states.ts).
 * - title: optional short heading ("Website Health").
 * - message: optional sentence replacing the default. Keep it to one.
 * - action: optional { label?, href } link; label defaults to the kind's usual action.
 * - children: optional custom action instead (a form button). Omit both when the only thing to do is wait.
 * - detail: optional node for technical diagnostics, e.g. a <Disclosure> shown to admins only.
 * - size: "md" (default, a padded block) or "sm" (one compact row inside a card).
 * - headingLevel: h2 or h3 for the title (default h3).
 */
export function EmptyState({
  kind,
  title,
  message,
  action,
  children,
  detail,
  size = "md",
  headingLevel = 3,
  className,
}: {
  kind: EmptyKind;
  title?: string;
  message?: ReactNode;
  action?: { label?: string; href: string };
  children?: ReactNode;
  detail?: ReactNode;
  size?: "sm" | "md";
  headingLevel?: 2 | 3;
  className?: string;
}) {
  const copy = EMPTY_COPY[kind];
  const tone = STATUS_TONES[copy.tone];
  const Icon = tone.icon;
  const H = headingLevel === 2 ? "h2" : "h3";
  const actionNode = action ? (
    <Link href={action.href} className={buttonVariants({ variant: "outline", size: size === "sm" ? "sm" : "default" })}>
      {action.label ?? copy.action ?? "Open"}
    </Link>
  ) : (
    children
  );
  return (
    <div
      role="status"
      className={cn(
        "flex text-text-2",
        size === "md" ? "flex-col items-center gap-2 px-4 py-8 text-center" : "flex-wrap items-center gap-x-3 gap-y-2 py-2",
        className,
      )}
    >
      <Icon className={cn("shrink-0", tone.ink, size === "md" ? "h-6 w-6" : "h-4 w-4")} aria-hidden />
      <div className={cn("min-w-0", size === "sm" && "flex-1 basis-48")}>
        {title && <H className={cn("text-text", size === "md" ? "type-section-title" : "text-sm font-semibold")}>{title}</H>}
        <p className={cn("type-body", size === "md" && "mx-auto max-w-md")}>{message ?? copy.message}</p>
      </div>
      {actionNode && <div className={cn(size === "md" && "mt-1")}>{actionNode}</div>}
      {detail && <div className={cn("w-full", size === "md" ? "mt-1 max-w-md text-left" : "")}>{detail}</div>}
    </div>
  );
}
