import "./landing.css";
import { Inter_Tight } from "next/font/google";
import Link from "next/link";
import Script from "next/script";
import { BrandMark } from "@/components/brand-mark";
import { appLink, site } from "@/lib/site";
import { PRODUCT_LINKS } from "./content";
import { SiteHeader } from "./site-header";

// Headline face, self-hosted and preloaded by Next with a size-matched fallback (no layout shift).
const display = Inter_Tight({ subsets: ["latin"], variable: "--font-display", display: "swap" });

// Google Tag Manager for conversion tracking (see ./track.ts). Only loads when configured.
const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID;

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`mn ${display.variable}`}>
      {GTM_ID && /^GTM-[A-Z0-9]+$/.test(GTM_ID) && (
        <Script id="gtm" strategy="afterInteractive">
          {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');`}
        </Script>
      )}
      <a href="#main" className="mn-skip">
        Skip to content
      </a>
      <SiteHeader appName={site.appName} signInHref={appLink("/login")} />
      <main id="main">{children}</main>
      <footer className="mn-footer">
        <div className="mn-wrap">
          <div className="mn-footer-grid">
            <div className="mn-footer-brand">
              <Link href="/" className="mn-logo mn-logo-sm">
                <BrandMark className="mn-logo-mark" />
                {site.appName}
              </Link>
              <p>The command center for digital marketing agencies.</p>
            </div>
            <nav aria-label="Product" className="mn-footer-col">
              <p className="mn-footer-h">Product</p>
              <ul>
                {PRODUCT_LINKS.map((l) => (
                  <li key={l.href}>
                    <Link href={`/${l.href}`}>{l.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
            <nav aria-label="Company" className="mn-footer-col">
              <p className="mn-footer-h">Company</p>
              <ul>
                <li>
                  <Link href="/#start">Early access</Link>
                </li>
                {site.contactEmail && (
                  <li>
                    <a href={`mailto:${site.contactEmail}`}>Contact</a>
                  </li>
                )}
              </ul>
            </nav>
            <nav aria-label="Resources" className="mn-footer-col">
              <p className="mn-footer-h">Resources</p>
              <ul>
                <li>
                  <Link href="/#faq">FAQ</Link>
                </li>
                <li>
                  <Link href="/privacy">Privacy policy</Link>
                </li>
                <li>
                  <Link href="/terms">Terms of service</Link>
                </li>
                <li>
                  <Link href="/privacy#google">Data handling</Link>
                </li>
              </ul>
            </nav>
            <nav aria-label="Account" className="mn-footer-col">
              <p className="mn-footer-h">Account</p>
              <ul>
                <li>
                  <a href={appLink("/login")}>Sign in</a>
                </li>
              </ul>
            </nav>
          </div>
          <div className="mn-footer-base">
            <span>
              © {new Date().getFullYear()} {site.company}
            </span>
            <span>Product names are trademarks of their owners. No endorsement implied.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
