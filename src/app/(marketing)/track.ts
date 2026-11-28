"use client";

// Conversion events for the marketing page. Pushed to the Google Tag Manager
// dataLayer when GTM is loaded (NEXT_PUBLIC_GTM_ID); a no-op otherwise.
//
// Events: cta_primary_click {position, cta_variant} (form submit attempt),
// cta_header_click {position}, cta_secondary_click {position}, nav_click {target},
// demo_question {question}, demo_figures_open {question},
// signup_start {position, cta_variant}, signup_complete {position, cta_variant}
// (once per successful form). Never put the email or other personal data here.

type DataLayerWindow = Window & { dataLayer?: Record<string, unknown>[] };

export function track(event: string, params: Record<string, string | number> = {}) {
  if (typeof window === "undefined") return;
  const w = window as DataLayerWindow;
  if (!Array.isArray(w.dataLayer)) return;
  w.dataLayer.push({ event, ...params });
}
