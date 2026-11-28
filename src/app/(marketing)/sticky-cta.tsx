"use client";

import { useEffect, useState } from "react";
import { CTA_LABEL } from "./signup-copy";
import { track } from "./track";

/** A button-styled link to the early-access form. Every extra CTA uses this, so there is one signup flow. */
export function CtaLink({ position, className = "mn-btn mn-btn-primary", children = CTA_LABEL }: { position: string; className?: string; children?: React.ReactNode }) {
  return (
    <a href="#start" className={className} onClick={() => track("early_access_click", { position })}>
      {children}
    </a>
  );
}

function inView(el: Element) {
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight && r.height > 0;
}

/**
 * Phones only (CSS hides it from 768px). Appears once the hero has scrolled
 * away, and hides while any signup form is on screen or any field has focus,
 * so it never covers an input or the on-screen keyboard.
 */
export function StickyCta() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let frame = 0;
    let focused = false;
    const update = () => {
      frame = 0;
      const hero = document.querySelector(".mn-hero");
      const pastHero = !!hero && hero.getBoundingClientRect().bottom < 0;
      const formOnScreen = Array.from(document.querySelectorAll("[data-mn-signup]")).some(inView);
      setShow(pastHero && !formOnScreen && !focused);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null;
      focused = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT");
      schedule();
    };
    const onFocusOut = () => {
      focused = false;
      schedule();
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  // Lets the stylesheet hide the header's CTA on phones while this bar is showing, so there is only one.
  useEffect(() => {
    const root = document.documentElement;
    if (show) root.dataset.mnSticky = "1";
    else delete root.dataset.mnSticky;
    return () => {
      delete root.dataset.mnSticky;
    };
  }, [show]);

  return (
    <div className={`mn-sticky${show ? " is-visible" : ""}`} aria-hidden={!show || undefined} inert={!show || undefined}>
      <div className="mn-wrap mn-sticky-inner">
        <span className="mn-sticky-text">Now onboarding agencies</span>
        <CtaLink position="sticky" className="mn-btn mn-btn-primary mn-sticky-btn" />
      </div>
    </div>
  );
}

/** scroll_depth at 25, 50, 75 and 90 percent, once each per page view. */
export function ScrollDepth() {
  useEffect(() => {
    const marks = [25, 50, 75, 90];
    const sent = new Set<number>();
    let frame = 0;
    const check = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight;
      if (max <= 0) return;
      const pct = ((window.scrollY + window.innerHeight) / max) * 100;
      for (const m of marks) {
        if (pct >= m && !sent.has(m)) {
          sent.add(m);
          track("scroll_depth", { percent: m });
        }
      }
      if (sent.size === marks.length) window.removeEventListener("scroll", schedule);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
    };
  }, []);
  return null;
}
