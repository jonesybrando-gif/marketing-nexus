import { PLATFORM_LABEL, type PlatformKey } from "@/lib/platforms";
import { cn } from "./ui/cn";

export const PLATFORM_DOT: Record<PlatformKey, string> = {
  GOOGLE_ADS: "#2a78d6",
  META_ADS: "#6250d6",
  MICROSOFT_ADS: "#1baf7a",
  GOOGLE_LSA: "#eda100",
};

/** Tile backgrounds: the platform hue, darkened where needed so the white glyph meets 4.5:1 (WCAG AA). */
export const PLATFORM_TILE: Record<PlatformKey, string> = {
  GOOGLE_ADS: "#2569c2",
  META_ADS: "#6250d6",
  MICROSOFT_ADS: "#0e7c56",
  GOOGLE_LSA: "#9a6200",
};

/** Short glyph shown inside the platform tile (a monogram, not the platform's trademarked logo). */
const GLYPH: Record<PlatformKey, string> = {
  GOOGLE_ADS: "G",
  META_ADS: "M",
  MICROSOFT_ADS: "Ms",
  GOOGLE_LSA: "L",
};

/** Small colored tile that identifies a platform at a glance. Pair with the name, or pass `title` when shown alone. */
export function PlatformIcon({ platform, size = "sm", className }: { platform: PlatformKey; size?: "xs" | "sm" | "md" | "lg"; className?: string }) {
  const dims = size === "xs" ? "h-4 w-4 text-[8px]" : size === "md" ? "h-8 w-8 text-xs" : size === "lg" ? "h-10 w-10 rounded-lg text-sm" : "h-5 w-5 text-[9px]";
  return (
    <span
      aria-hidden
      title={PLATFORM_LABEL[platform]}
      className={cn("inline-flex shrink-0 items-center justify-center rounded-[5px] font-bold leading-none text-white", dims, className)}
      style={{ background: PLATFORM_TILE[platform] }}
    >
      {GLYPH[platform]}
    </span>
  );
}

/** Overlapping platform tiles, e.g. on a client card. Names are given to screen readers. */
export function PlatformIcons({ platforms, size = "sm" }: { platforms: PlatformKey[]; size?: "xs" | "sm" }) {
  const unique = [...new Set(platforms)];
  if (!unique.length) return null;
  return (
    <span className="inline-flex items-center -space-x-1">
      {unique.map((p) => <PlatformIcon key={p} platform={p} size={size} className="ring-2 ring-surface" />)}
      <span className="sr-only">{unique.map((p) => PLATFORM_LABEL[p]).join(", ")}</span>
    </span>
  );
}

export function PlatformLabel({ platform }: { platform: PlatformKey }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-text-2">
      <PlatformIcon platform={platform} size="xs" />
      {PLATFORM_LABEL[platform]}
    </span>
  );
}
