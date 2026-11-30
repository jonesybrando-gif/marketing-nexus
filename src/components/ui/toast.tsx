"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, X } from "lucide-react";

const EVENT = "mn:toast";

/**
 * Shows a short success notification ("Alerts muted for Summit HVAC"): call toast("…")
 * from any client component; <Toaster /> (in the app layout) shows it. Use it for
 * actions whose result isn't visible where the person clicked (the row closed,
 * the page refreshed). Inline "Saved" text beside a form stays the norm otherwise.
 */
export function toast(message: string) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: message }));
}

/** How long a toast stays, in ms (long enough to read; it can also be closed). */
export const TOAST_MS = 5000;

/**
 * The one place toasts appear: bottom centre, above the phone bottom bar.
 * A polite live region, so screen readers announce it without moving focus.
 * One at a time; a new toast replaces the old one.
 */
export function Toaster() {
  const [msg, setMsg] = useState<{ text: string; key: number } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setMsg({ text: (e as CustomEvent<string>).detail, key: Date.now() });
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), TOAST_MS);
    return () => clearTimeout(t);
  }, [msg]);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom,0px)+0.75rem)] z-[70] flex justify-center px-4 md:bottom-6">
      {msg && (
        <div key={msg.key} className="card-frame pointer-events-auto flex max-w-md items-center gap-2 py-2 pr-1 pl-3 shadow-lg">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-good-ink" aria-hidden />
          <span className="type-body text-text">{msg.text}</span>
          <button type="button" onClick={() => setMsg(null)} aria-label="Dismiss" className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-3 hover:bg-surface-2 hover:text-text md:h-8 md:w-8">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
