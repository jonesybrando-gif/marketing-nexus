// Brand colour helpers. Agencies pick any brand colour, so text drawn on it
// (buttons, the logo initial) must switch between black and white to stay
// readable. WCAG 2.x relative luminance and contrast ratio.

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

/** WCAG relative luminance, 0 (black) to 1 (white). Invalid colours count as black. */
export function luminance(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colours, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Black or white, whichever reads better on `hex`. */
export function inkFor(hex: string): "#000" | "#fff" {
  return contrastRatio(hex, "#000") > contrastRatio(hex, "#fff") ? "#000" : "#fff";
}

/**
 * CSS custom properties for an agency brand colour, for CLIENT-FACING views only (client portal,
 * share links, "Preview as client", the branding preview). The staff workspace uses the fixed
 * Marketing Nexus tokens in globals.css and never calls this.
 * - --brand: the colour; --brand-ink: black or white text on it.
 * - --brand-hover: a hover shade that moves away from the ink (so text on it keeps its contrast).
 * - --brand-text: the colour as text, mixed toward the text colour so a light colour still reads
 *   (the same mix the app used before Phase A).
 */
export function brandStyle(hex: string): Record<string, string> {
  const ink = inkFor(hex);
  return {
    "--brand": hex,
    "--brand-ink": ink,
    "--brand-hover": `color-mix(in srgb, ${hex} 88%, ${ink === "#000" ? "#fff" : "#000"})`,
    "--brand-text": `color-mix(in srgb, ${hex} 72%, var(--text))`,
  };
}
