"use client";

import { useEffect, useRef } from "react";
import { clampScroll, readScroll, scrollKey } from "@/lib/list-context";

/**
 * Keeps this page's scroll position per URL (path and query) in
 * sessionStorage and restores it when the page is shown again: browser Back,
 * or an in-app link back to the same list. Saved while scrolling and just
 * before any click (a link may navigate away); restored once the list has
 * rendered, retrying briefly while the page is still growing.
 */
export function useScrollMemory(pathname: string, search: string, ready = true) {
  // Restore only when the page is shown (mount); changing the search or tab in place keeps the scroll where it is.
  const restored = useRef(false);
  useEffect(() => {
    if (!ready || typeof window === "undefined") return;
    const key = scrollKey(pathname, search);
    let saved: number | null = null;
    try {
      saved = readScroll(window.sessionStorage.getItem(key));
    } catch {
      saved = null;
    }
    let frozen = false;
    let timer: number | undefined;
    let retry: number | undefined;
    const save = () => {
      if (frozen) return;
      try {
        window.sessionStorage.setItem(key, String(Math.round(window.scrollY)));
      } catch {
        // Private mode or storage full: the URL still keeps search, tab and sort.
      }
    };
    const restore = !restored.current;
    restored.current = true;
    if (restore && saved) {
      let tries = 0;
      const attempt = () => {
        window.scrollTo({ top: clampScroll(saved!, document.documentElement.scrollHeight, window.innerHeight), behavior: "instant" as ScrollBehavior });
        if (Math.abs(window.scrollY - saved!) > 2 && tries++ < 20) retry = window.setTimeout(attempt, 50);
      };
      attempt();
    }
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(save, 120);
    };
    // A click may start a navigation: save now and ignore the jump to the top that follows it.
    const onClick = () => {
      window.clearTimeout(timer);
      save();
      frozen = true;
      window.setTimeout(() => (frozen = false), 1500);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", save);
    document.addEventListener("click", onClick, true);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(retry);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", save);
      document.removeEventListener("click", onClick, true);
    };
  }, [pathname, search, ready]);
}
