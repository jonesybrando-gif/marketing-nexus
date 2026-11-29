"use client";

import { useEffect, type RefObject } from "react";

export const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal behaviour for a drawer or sheet while `open`: moves focus inside,
 * traps Tab, closes on Escape, locks page scrolling, and returns focus to the
 * opener when it closes. `closeAbove` (px) also closes it when the window
 * grows past that width (a phone-only sheet hidden by the desktop layout).
 */
export function useDialog(open: boolean, panel: RefObject<HTMLElement | null>, close: () => void, opts: { opener?: RefObject<HTMLElement | null>; closeAbove?: number } = {}) {
  const { opener, closeAbove } = opts;
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const back = opener?.current ?? (document.activeElement as HTMLElement | null);
    panel.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (e.key !== "Tab" || !panel.current) return;
      const els = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!els.length) return;
      const first = els[0];
      const last = els[els.length - 1];
      if (e.shiftKey && (document.activeElement === first || !panel.current.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !panel.current.contains(document.activeElement))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const wide = closeAbove ? window.matchMedia(`(min-width: ${closeAbove}px)`) : null;
    const onWide = () => wide?.matches && close();
    wide?.addEventListener("change", onWide);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
      wide?.removeEventListener("change", onWide);
      back?.focus?.({ preventScroll: true });
    };
    // `close` is recreated each render by callers; the effect only follows `open`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}
