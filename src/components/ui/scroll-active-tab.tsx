"use client";

import { useEffect, useRef } from "react";

/** Put inside a horizontally scrolling tab bar: on phones, scrolls the current tab (aria-current) into view. */
export function ScrollActiveTab() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const nav = ref.current?.parentElement;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = Math.max(0, active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2);
  });
  return <span ref={ref} hidden />;
}
