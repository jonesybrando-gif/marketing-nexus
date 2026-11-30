import type { ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { Menu, type MenuSection } from "./menu";
import { cn } from "./cn";

/**
 * The top of a page: one title, at most one short description, one primary
 * action and the rest in a "More" menu (brief: one primary action per screen).
 *
 * Props
 * - title: 1 to 4 words. Rendered as the page's only <h1>.
 * - description: optional one short sentence under the title.
 * - eyebrow: optional line above the title (a breadcrumb or back link).
 * - primaryAction: optional node, usually one <Button> or link styled with buttonVariants().
 * - secondaryActions: optional link sections, shown in a "More" menu (Menu's MenuSection[]).
 * - actions: optional extra nodes beside the primary action when a link menu doesn't fit
 *   (e.g. a form button); keep it rare.
 * - meta: optional compact line under the title (date range, last updated).
 * On phones the actions wrap under the title; the primary action stays first.
 */
export function PageHeader({
  title,
  description,
  eyebrow,
  primaryAction,
  secondaryActions,
  actions,
  meta,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  primaryAction?: ReactNode;
  secondaryActions?: MenuSection[];
  actions?: ReactNode;
  meta?: ReactNode;
  className?: string;
}) {
  const hasSecondary = !!secondaryActions?.some((s) => s.items.length > 0);
  return (
    <header className={cn("mb-6 flex flex-wrap items-start justify-between gap-x-4 gap-y-3", className)}>
      <div className="min-w-0 flex-1 basis-64">
        {eyebrow && <div className="mb-1 type-small text-text-3">{eyebrow}</div>}
        <h1 className="type-page-title text-text">{title}</h1>
        {description && <p className="mt-1.5 max-w-prose type-body text-text-2">{description}</p>}
        {meta && <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 type-small text-text-3">{meta}</div>}
      </div>
      {(primaryAction || hasSecondary || actions) && (
        <div className="flex flex-wrap items-center gap-2">
          {primaryAction}
          {actions}
          {hasSecondary && <Menu label="More" icon={<MoreHorizontal className="h-4 w-4" aria-hidden />} sections={secondaryActions!} />}
        </div>
      )}
    </header>
  );
}
