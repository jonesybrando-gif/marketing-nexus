"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { activeSettingsItem, SETTINGS_NAV } from "@/lib/settings-nav";
import { cn } from "@/components/ui/cn";

/**
 * Settings sections in three groups (Workspace, Marketing data, Client
 * reporting). A side list from lg; on smaller screens one "section" button that
 * opens the same grouped list. Same routes as before.
 */
export function SettingsTabs() {
  const path = usePathname();
  const active = activeSettingsItem(path);
  const list = (onPhone: boolean) => (
    <div className={cn("flex flex-col", onPhone ? "gap-3 p-2" : "gap-5")}>
      {SETTINGS_NAV.map((g) => (
        <div key={g.label}>
          <p className="px-3 pb-1 text-xs font-semibold tracking-wide text-text-3 uppercase">{g.label}</p>
          <ul className="flex flex-col">
            {g.items.map((i) => {
              const on = active?.href === i.href;
              return (
                <li key={i.href}>
                  <Link
                    href={i.href}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center rounded-lg px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring lg:min-h-9",
                      on ? "bg-surface-2 font-medium text-text" : "text-text-2 hover:bg-surface-2 hover:text-text",
                    )}
                  >
                    {i.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
  return (
    <>
      <nav aria-label="Settings sections" className="hidden lg:block">{list(false)}</nav>
      {/* key: closes the list after moving to another section. */}
      <details key={path} className="group rounded-xl border border-border bg-surface lg:hidden">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
          <span><span className="text-text-3">Section: </span><span className="font-medium">{active?.label ?? "Choose"}</span></span>
          <ChevronDown className="h-4 w-4 text-text-3 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <nav aria-label="Settings sections" className="border-t border-border">{list(true)}</nav>
      </details>
    </>
  );
}

/** The Settings page frame: title, grouped navigation and the section's content. */
export function SettingsFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-4">
      <h1 className="type-page-title text-text">Settings</h1>
      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8">
        <div className="lg:sticky lg:top-4 lg:self-start">
          <SettingsTabs />
        </div>
        <div className="flex min-w-0 flex-col gap-5">{children}</div>
      </div>
    </div>
  );
}
