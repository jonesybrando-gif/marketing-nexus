"use client";

import { useEffect } from "react";

/**
 * Scrolls to an element once, on arrival, and moves focus to it (it needs
 * tabIndex={-1}), so a link that points at one part of a page (the critical
 * findings, an ad account) lands there for mouse and keyboard users alike.
 */
export function ScrollTarget({ targetId }: { targetId: string }) {
  useEffect(() => {
    const el = document.getElementById(targetId);
    if (!el) return;
    el.scrollIntoView({ block: "start" });
    el.focus({ preventScroll: true });
  }, [targetId]);
  return null;
}
