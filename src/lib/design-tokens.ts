// The staff workspace palette (UX refinement Phase A), as data for the internal
// design-system page (/dev/design). The source of truth is globals.css; a unit
// test (lib/__tests__/staff-palette.test.ts) checks every value here matches it.

export interface PaletteToken {
  /** CSS custom property name, without the leading "--". */
  name: string;
  hex: string;
  role: string;
  /** Measured against these backgrounds on the design page. */
  on?: ("surface" | "background")[];
  /** Fill colours: the colour of text drawn on them. */
  inkOn?: string;
}

export const PALETTE: PaletteToken[] = [
  { name: "brand", hex: "#ea7a2b", role: "Accent fill: primary buttons, active nav edge, progress. Never text on white.", inkOn: "#18181b" },
  { name: "brand-hover", hex: "#de6c1c", role: "Primary button hover", inkOn: "#18181b" },
  { name: "brand-text", hex: "#a9510d", role: "Accent as text and links", on: ["surface", "background"] },
  { name: "brand-tint", hex: "#fdf1e7", role: "Current nav item, selected rows" },
  { name: "text", hex: "#18181b", role: "Charcoal: headings, values, body", on: ["surface", "background"] },
  { name: "text-2", hex: "#46453f", role: "Secondary text, labels", on: ["surface", "background"] },
  { name: "text-3", hex: "#5c5b56", role: "Tertiary text, metadata", on: ["surface", "background"] },
  { name: "background", hex: "#f7f7f5", role: "Page background (warm neutral)" },
  { name: "surface", hex: "#ffffff", role: "Cards, panels, menus" },
  { name: "surface-2", hex: "#f3f3f0", role: "Hover and quiet fills" },
  { name: "border", hex: "#e8e7e2", role: "Card and divider lines" },
  { name: "border-strong", hex: "#cfcec8", role: "Inputs and secondary buttons" },
  { name: "focus-ring", hex: "#1c5cab", role: "Keyboard focus (blue: never the brand or a status)", on: ["surface", "background"] },
  { name: "critical-ink", hex: "#a52a2a", role: "Urgent: text and icons", on: ["surface", "background"] },
  { name: "critical", hex: "#d03b3b", role: "Urgent: dots and fills", inkOn: "#ffffff" },
  { name: "warning-ink", hex: "#6e5600", role: "Watch: text and icons (yellow amber, not orange)", on: ["surface", "background"] },
  { name: "dot-watch", hex: "#d9a300", role: "Watch: dots (decorative; words carry it)" },
  { name: "good-ink", hex: "#0a6b0a", role: "On track: text and icons", on: ["surface", "background"] },
  { name: "good", hex: "#0ca30c", role: "On track: dots" },
  { name: "info-ink", hex: "#1c5cab", role: "Information", on: ["surface", "background"] },
  { name: "ai", hex: "#27272a", role: "AI: sparkle icon, suggestion badges (neutral charcoal, not purple or orange)", on: ["surface", "background"] },
  { name: "ai-bg", hex: "#f3f3f0", role: "AI: badge and card wash" },
];

/** The scale in globals.css (type-* utilities), for the design page. */
export const TYPE_SCALE: { cls: string; name: string; size: string; sample: string }[] = [
  { cls: "type-page-title", name: "Page title", size: "24px phone · 26px desktop · 650", sample: "Budgets" },
  { cls: "type-section-title", name: "Section heading", size: "18px · 600", sample: "Today's priorities" },
  { cls: "type-card-title", name: "Card heading", size: "15px · 600", sample: "Monthly performance" },
  { cls: "type-kpi", name: "KPI value", size: "28px phone · 32px desktop · 650", sample: "$57,931" },
  { cls: "type-body", name: "Body", size: "15px phone · 14px desktop", sample: "Expected to finish $751 under budget." },
  { cls: "type-table", name: "Table", size: "14px", sample: "Summit HVAC · Google Ads · $7,500" },
  { cls: "type-th", name: "Table header", size: "12px · 600", sample: "Monthly budget" },
  { cls: "type-small", name: "Secondary", size: "13px", sample: "Data through Nov 28" },
];
