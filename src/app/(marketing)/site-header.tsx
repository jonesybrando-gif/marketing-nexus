"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BrandMark } from "@/components/brand-mark";
import { PRODUCT_LINKS } from "./content";
import { track } from "./track";


const MAIN_LINKS = [
  { href: "#how", label: "How It Works" },
  { href: "#why", label: "Why Marketing Nexus" },
  { href: "#faq", label: "FAQ" },
] as const;

/**
 * Sticky site header: a Product disclosure menu (links to homepage sections),
 * three section links, Sign in and the primary CTA. Below 960px the links move
 * into a menu panel while the CTA stays visible.
 */
export function SiteHeader({ appName, signInHref }: { appName: string; signInHref: string }) {
  const [productOpen, setProductOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const productRef = useRef<HTMLDivElement>(null);
  const productBtn = useRef<HTMLButtonElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!productOpen && !menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (productOpen) {
        setProductOpen(false);
        productBtn.current?.focus();
      }
      if (menuOpen) {
        setMenuOpen(false);
        menuBtn.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (productOpen && productRef.current && !productRef.current.contains(e.target as Node)) setProductOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [productOpen, menuOpen]);

  const nav = (target: string) => {
    track("nav_click", { target });
    setProductOpen(false);
    setMenuOpen(false);
  };

  return (
    <header className={`mn-header${menuOpen ? " is-menu-open" : ""}`}>
      <div className="mn-wrap mn-header-inner">
        <Link href="/" className="mn-logo" aria-label={`${appName} home`}>
          <BrandMark className="mn-logo-mark" />
          <span>{appName}</span>
        </Link>

        <nav aria-label="Site" className="mn-nav">
          <div className="mn-nav-product" ref={productRef}>
            <button
              type="button"
              ref={productBtn}
              className="mn-nav-link mn-nav-btn"
              aria-expanded={productOpen}
              aria-controls="product-menu"
              onClick={() => setProductOpen((v) => !v)}
            >
              Product <span aria-hidden className="mn-chev" />
            </button>
            <div id="product-menu" className="mn-menu" hidden={!productOpen}>
              <ul>
                {PRODUCT_LINKS.map((l) => (
                  <li key={l.href}>
                    <a href={l.href} onClick={() => nav(l.href)}>
                      <strong>{l.label}</strong>
                      <span>{l.note}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          {MAIN_LINKS.map((l) => (
            <a key={l.href} href={l.href} className="mn-nav-link" onClick={() => nav(l.href)}>
              {l.label}
            </a>
          ))}
        </nav>

        <div className="mn-header-actions">
          <a href={signInHref} className="mn-nav-signin">
            Sign in
          </a>
          <a href="#start" className="mn-btn mn-btn-primary mn-btn-sm" onClick={() => track("cta_header_click", { position: "header" })}>
            Get early access
          </a>
          <button
            type="button"
            ref={menuBtn}
            className="mn-menu-btn"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen((v) => !v)}
          >
            <span className="mn-sr">{menuOpen ? "Close menu" : "Open menu"}</span>
            <span aria-hidden className="mn-burger" />
          </button>
        </div>
      </div>

      <div id="mobile-menu" className="mn-mobile-menu" hidden={!menuOpen}>
        <nav aria-label="Site, mobile" className="mn-wrap">
          <p className="mn-mobile-label">Product</p>
          <ul>
            {PRODUCT_LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} onClick={() => nav(l.href)}>
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
          <ul className="mn-mobile-main">
            {MAIN_LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} onClick={() => nav(l.href)}>
                  {l.label}
                </a>
              </li>
            ))}
            <li>
              <a href={signInHref}>Sign in</a>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}

/** An in-page link that records a click, e.g. the hero's secondary CTA. */
export function TrackedLink({ href, event, params, className, children }: { href: string; event: string; params?: Record<string, string>; className?: string; children: React.ReactNode }) {
  return (
    <a href={href} className={className} onClick={() => track(event, params)}>
      {children}
    </a>
  );
}
