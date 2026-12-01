// The ways to share a report (brief section 22), plus Download: the one place to send,
// schedule or download it. Pure, so old links (#links, #schedule, #portal) keep opening the right option.

export const SHARE_OPTIONS = ["link", "email", "schedule", "portal", "download"] as const;
export type ShareOption = (typeof SHARE_OPTIONS)[number];

/** Old anchors and their option. */
const ALIASES: Record<string, ShareOption> = {
  link: "link",
  links: "link",
  email: "email",
  send: "email",
  schedule: "schedule",
  portal: "portal",
  invite: "portal",
  download: "download",
  pdf: "download",
  csv: "download",
};

/** The option a URL hash ("#schedule") or ?option= value asks for, or null to show the choices. */
export function shareOptionFrom(value: string | null | undefined): ShareOption | null {
  if (!value) return null;
  return ALIASES[value.replace(/^#/, "").toLowerCase()] ?? null;
}
