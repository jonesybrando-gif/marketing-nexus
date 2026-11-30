import type { DashboardWidget } from "./types";
import type { ReportLayout } from "./report-sections";
import { moveWidget, resizeWidget, sortByPosition } from "./layout";

/**
 * Editing helpers shared by the report, dashboard and template editors. They
 * only rearrange what is already in the layout; the saved format is unchanged.
 */

/** Swaps a section with its neighbour (dir -1 = up, 1 = down). Out of range: the same layout. */
export function moveSection(layout: ReportLayout, id: string, dir: -1 | 1): ReportLayout {
  const i = layout.sections.findIndex((s) => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= layout.sections.length) return layout;
  const sections = [...layout.sections];
  [sections[i], sections[j]] = [sections[j], sections[i]];
  return { ...layout, sections };
}

/** Removes a section. The last section of a type removed on purpose is remembered, so it isn't added back automatically. */
export function removeSection(layout: ReportLayout, id: string): ReportLayout {
  const gone = layout.sections.find((s) => s.id === id);
  const sections = layout.sections.filter((s) => s.id !== id);
  const removed = gone && !sections.some((s) => s.type === gone.type) ? [...new Set([...layout.removed, gone.type])] : layout.removed;
  return { ...layout, sections, removed };
}

/** Whether two widgets read the same data (no fresh preview needed). */
export const sameData = (a: DashboardWidget | undefined, b: DashboardWidget) =>
  !!a && a.kind === b.kind && (a.metrics ?? []).join() === (b.metrics ?? []).join() && (a.dimension ?? "") === (b.dimension ?? "") && (a.range ?? "") === (b.range ?? "");

/**
 * Applies a widget's edited settings to its grid: the widget is replaced, and a
 * new size or column is placed without overlapping the others. `changed` says
 * the widget now reads different data (load a fresh preview).
 */
export function applyWidgetSettings(widgets: DashboardWidget[], w: DashboardWidget): { widgets: DashboardWidget[]; changed: boolean } {
  const before = widgets.find((x) => x.id === w.id);
  let next = widgets.map((x) => (x.id === w.id ? w : x));
  if (before && (before.w !== w.w || before.h !== w.h || before.x !== w.x)) next = resizeWidget(moveWidget(next, w.id, w.x, w.y), w.id, w.w, w.h);
  return { widgets: next, changed: !sameData(before, w) };
}

/** The section's widgets in reading order (top to bottom, left to right), for the editor's outline. */
export const widgetOutline = (widgets: DashboardWidget[]) => sortByPosition(widgets);

/** The id to select after the selected section is removed: the next one, else the previous, else none. */
export function selectionAfterRemove(ids: string[], removed: string): string | null {
  const i = ids.indexOf(removed);
  if (i < 0) return ids[0] ?? null;
  const rest = ids.filter((x) => x !== removed);
  return rest[Math.min(i, rest.length - 1)] ?? null;
}
