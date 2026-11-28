"use client";

// Conversion events for the marketing page. Pushed to the Google Tag Manager
// dataLayer when GTM is loaded (NEXT_PUBLIC_GTM_ID); a no-op otherwise.
//
// Events (names match the GA4 plan):
//   early_access_click {position}      any button or link that leads to the signup form
//   early_access_form_start {position} first focus in a form's email field
//   generate_lead {position}           only after the server confirms the request was saved
//   demo_interaction {question}        a sample question chosen in the demo
//   scroll_depth {percent}             25, 50, 75 and 90, once each per page view
//   nav_click {target}                 header and menu links
// setup_call_booked and first_client_connected happen outside this site and
// are not sent from here. Never put the email or other personal data here.

export type TrackEvent = "early_access_click" | "early_access_form_start" | "generate_lead" | "demo_interaction" | "scroll_depth" | "nav_click";

type DataLayerWindow = Window & { dataLayer?: Record<string, unknown>[] };

export function track(event: TrackEvent, params: Record<string, string | number> = {}) {
  if (typeof window === "undefined") return;
  const w = window as DataLayerWindow;
  if (!Array.isArray(w.dataLayer)) return;
  w.dataLayer.push({ event, ...params });
}
