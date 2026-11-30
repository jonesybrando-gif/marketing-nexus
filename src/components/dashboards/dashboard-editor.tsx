"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Maximize2, Minimize2, Plus, RotateCcw } from "lucide-react";
import type { MetricSource } from "@/lib/metrics-registry";
import type { DashboardWidget } from "@/lib/dashboards/types";
import type { DashboardData, WidgetData } from "@/lib/dashboards/widget-data";
import { MAX_WIDGETS, parseWidgets } from "@/lib/dashboards/parse";
import { newWidgetId, placeNew } from "@/lib/dashboards/layout";
import { previewWidgetAction, saveDashboardWidgetsAction, type DashboardResult } from "@/server/dashboards/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/components/ui/cn";
import type { AdSlots } from "./widget-view";
import { WidgetLibrary, type WidgetDraft } from "./widget-library";
import { EditableGrid } from "./editable-grid";
import { WidgetSettings } from "./widget-settings";
import { EditorPanels, PanelItem, SettingsDrawer, usePanelsShown, useWide } from "./editor-panels";
import { applyWidgetSettings, widgetOutline } from "@/lib/dashboards/editor";
import { KIND_LABEL, widgetTitle } from "@/lib/dashboards/describe";

export interface DashboardEditorProps {
  /** The saved dashboard; may be null when `saveAction` saves elsewhere (e.g. a client's Report). */
  dashboardId: string | null;
  name: string;
  widgets: DashboardWidget[];
  data: DashboardData;
  currency: string;
  slots?: AdSlots;
  /** null for agency templates: no client data, widgets show placeholders. */
  clientId: string | null;
  linked: MetricSource[];
  /** The page's range and comparison, for previews of new or changed widgets. */
  rangeParams: { range?: string; compare?: string; from?: string; to?: string };
  /** Where Save and Cancel go. */
  doneHref: string;
  /** Saves the widgets instead of the dashboard row (a bound server action). */
  saveAction?: (widgets: DashboardWidget[]) => Promise<DashboardResult>;
  /** Fixed heading in place of the name field (the name then isn't editable). */
  heading?: string;
  /** Default layout offered by "Reset to default" (applied to the draft; saved with Save). */
  resetWidgets?: DashboardWidget[];
}

export const sameWidget = (a: DashboardWidget | undefined, b: DashboardWidget) =>
  !!a && a.kind === b.kind && (a.metrics ?? []).join() === (b.metrics ?? []).join() && (a.dimension ?? "") === (b.dimension ?? "") && (a.range ?? "") === (b.range ?? "");

export const templateData = (w: DashboardWidget): WidgetData | undefined =>
  w.kind === "text" ? { kind: "text" } : w.kind === "pacing" || w.kind === "campaigns" ? { kind: w.kind } : { kind: "empty", reason: "no_data", source: null, message: "Shows each client's data once applied." };

/**
 * Edit mode for a dashboard: drag the handle to move a widget, drag the
 * corner to resize, add widgets from the library, change them in the settings
 * popover, then Save or Cancel. Keyboard: arrows move the focused handle,
 * Shift+arrows resize. Unsaved changes are protected on leaving.
 */
export function DashboardEditor({ dashboardId, name: initialName, widgets: initialWidgets, data: initialData, currency, slots, clientId, linked, rangeParams, doneHref, saveAction, heading, resetWidgets }: DashboardEditorProps) {
  const [saved, setSaved] = useState({ widgets: initialWidgets, name: initialName });
  const [widgets, setWidgets] = useState(initialWidgets);
  const [name, setName] = useState(initialName);
  const [data, setData] = useState<DashboardData>(() => (clientId ? initialData : Object.fromEntries(initialWidgets.map((w) => [w.id, templateData(w)!]))));
  const [library, setLibrary] = useState(false);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const [pending, start] = useTransition();
  const leaving = useRef(false);
  /** Saved and on the way back: the navigation runs outside the save transition, so it can't be left pending. */
  const [exiting, setExiting] = useState(false);
  /** The widget whose settings the right panel (or the drawer) shows. */
  const [widgetId, setWidgetId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [wide, setWide] = useWide("mn:dashboard-editor-wide");
  const panelsShown = usePanelsShown();

  const dirty = useMemo(() => name.trim() !== saved.name || JSON.stringify(widgets) !== JSON.stringify(saved.widgets), [name, widgets, saved]);

  // Previews for added or changed widgets (saved ones come with the page).
  const preview = useCallback(
    (w: DashboardWidget) => {
      if (!clientId) return setData((d) => ({ ...d, [w.id]: templateData(w)! }));
      if (w.kind === "text") return setData((d) => ({ ...d, [w.id]: { kind: "text" } }));
      setData((d) => {
        const n = { ...d };
        delete n[w.id];
        return n;
      });
      previewWidgetAction(clientId, w, rangeParams)
        .then((res) => setData((d) => ({ ...d, [w.id]: res })))
        .catch(() => setData((d) => ({ ...d, [w.id]: { kind: "empty", reason: "no_data", source: null, message: "Preview unavailable. It will load after saving." } })));
    },
    [clientId, rangeParams],
  );

  // A new range from the date picker: saved widgets get fresh server data; refresh the rest.
  const rangeKey = JSON.stringify(rangeParams);
  const firstRange = useRef(rangeKey);
  useEffect(() => {
    if (firstRange.current === rangeKey || !clientId) return;
    firstRange.current = rangeKey;
    setData(initialData);
    for (const w of widgets) if (!sameWidget(initialWidgets.find((s) => s.id === w.id), w)) preview(w);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeKey]);

  // Unsaved-changes protection: browser close/reload, and in-app links.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (leaving.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.closest("[data-editor-allow-nav]")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      // Range changes stay on this page and keep the draft.
      if (url.pathname === location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaveTo(url.pathname + url.search + url.hash);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  const go = (href: string) => {
    leaving.current = true;
    // A full page load: router.push (with or without refresh) sometimes never completed after
    // saving, leaving "Saving…" on screen; a load always shows the saved layout.
    window.location.assign(href);
  };

  // --- Add, change, remove ---
  const add = (drafts: WidgetDraft[]) => {
    let next = widgets;
    const added: DashboardWidget[] = [];
    for (const dft of drafts) {
      if (next.length >= MAX_WIDGETS) break;
      const box = placeNew(next, dft.kind, newWidgetId());
      const w = { ...dft, ...box } as DashboardWidget;
      const ok = parseWidgets([w]);
      if (!ok.ok) {
        setError(ok.error);
        continue;
      }
      next = [...next, ok.widgets[0]];
      added.push(ok.widgets[0]);
    }
    if (!added.length) return;
    setWidgets(next);
    setError(null);
    added.forEach(preview);
    setAnnounce(`${added.length} widget${added.length === 1 ? "" : "s"} added.`);
    // Show the first new widget.
    requestAnimationFrame(() => document.getElementById(`widget-${added[0].id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };
  const save = () =>
    start(async () => {
      setError(null);
      try {
        const res = saveAction ? await saveAction(widgets) : dashboardId ? await saveDashboardWidgetsAction(dashboardId, widgets, name) : { ok: false as const, error: "Nothing to save to." };
        if (!res.ok) return setError(res.error);
        setSaved({ widgets, name: name.trim() });
        setExiting(true);
        go(doneHref);
      } catch {
        setError("The dashboard couldn't be saved. Check your connection and try again.");
      }
    });
  const cancel = () => (dirty ? setLeaveTo(doneHref) : go(doneHref));
  const reset = () => {
    if (!resetWidgets) return;
    setWidgets(resetWidgets);
    setError(null);
    // Widgets matching the saved ones keep their data; the rest load a preview.
    for (const w of resetWidgets) if (!sameWidget(initialWidgets.find((s) => s.id === w.id), w)) preview(w);
    setAnnounce("Layout reset to the default. Save to keep it.");
  };


  const selectedWidget = widgetId ? widgets.find((w) => w.id === widgetId) ?? null : null;
  const selectWidget = (id: string | null) => {
    setWidgetId(id);
    setDrawer(id !== null && (!panelsShown() || wide));
    if (id) requestAnimationFrame(() => document.getElementById(`widget-${id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };
  const applyWidget = (w: DashboardWidget) => {
    const r = applyWidgetSettings(widgets, w);
    setWidgets(r.widgets);
    if (r.changed) preview(w);
    setDrawer(false);
    setAnnounce("Widget updated.");
  };
  const removeWidget = (id: string) => {
    setWidgets((ws) => ws.filter((w) => w.id !== id));
    setWidgetId(null);
    setDrawer(false);
    setAnnounce("Widget removed.");
  };
  const settingsTitle = selectedWidget ? "Widget settings" : "Settings";
  const settings = selectedWidget ? (
    <WidgetSettings
      key={`${selectedWidget.id}-${selectedWidget.x}-${selectedWidget.y}-${selectedWidget.w}-${selectedWidget.h}`}
      panel
      widget={selectedWidget}
      linked={clientId ? linked : undefined}
      onApply={applyWidget}
      onRemove={() => removeWidget(selectedWidget.id)}
      onClose={() => { setWidgetId(null); setDrawer(false); }}
    />
  ) : (
    <p className="text-sm text-text-2">Select a widget to change its data, style or size.</p>
  );
  const widgetsPanel = (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5">
        <p className="type-card-title">Widgets</p>
        <span className="text-xs text-text-3 tabular">{widgets.length}</span>
      </div>
      {widgets.length === 0 ? (
        <p className="px-3 py-3 text-sm text-text-3">No widgets yet.</p>
      ) : (
        <ul className="flex flex-col py-1">
          {widgetOutline(widgets).map((w) => (
            <PanelItem key={w.id} label={widgetTitle(w) || KIND_LABEL[w.kind]} hint={KIND_LABEL[w.kind]} selected={widgetId === w.id} onSelect={() => selectWidget(widgetId === w.id ? null : w.id)} />
          ))}
        </ul>
      )}
      <div className="mt-auto flex flex-col gap-1 border-t border-border p-2">
        <Button type="button" variant="ghost" size="sm" className="justify-start" onClick={() => setLibrary(true)} disabled={widgets.length >= MAX_WIDGETS}>
          <Plus className="h-4 w-4" aria-hidden /> Add widget
        </Button>
        {resetWidgets && (
          <Button type="button" variant="ghost" size="sm" className="justify-start" onClick={reset} disabled={pending}>
            <RotateCcw className="h-4 w-4" aria-hidden /> Reset to default
          </Button>
        )}
      </div>
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Sticky, so Save, Cancel and Add widget stay in reach on a long dashboard. */}
      <div className="sticky top-14 z-30 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface/95 px-4 py-3 shadow-sm backdrop-blur md:top-4">
        <div className="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-auto">
          {heading ? (
            <p className="text-sm font-semibold">{heading}</p>
          ) : (
            <>
              <label htmlFor="dash-name" className="sr-only">Dashboard name</label>
              <Input id="dash-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="max-w-sm font-medium" />
            </>
          )}
          <span className="hidden text-xs text-text-3 sm:inline">{widgets.length}/{MAX_WIDGETS} widgets{dirty && " · unsaved changes"}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={() => setLibrary(true)} disabled={widgets.length >= MAX_WIDGETS} className="max-lg:min-h-11">
            <Plus className="h-4 w-4" aria-hidden /> Add widget
          </Button>
          {resetWidgets && (
            <Button type="button" variant="ghost" onClick={reset} disabled={pending} className={cn("max-lg:min-h-11", !wide && "lg:hidden")}>
              <RotateCcw className="h-4 w-4" aria-hidden /> Reset to default
            </Button>
          )}
          <Button type="button" variant="ghost" className="hidden lg:inline-flex" aria-pressed={wide} onClick={() => { setWide(!wide); setDrawer(false); }} title={wide ? "Show the Widgets and Settings panels" : "Hide the side panels to see the whole dashboard"}>
            {wide ? <Minimize2 className="h-4 w-4" aria-hidden /> : <Maximize2 className="h-4 w-4" aria-hidden />} {wide ? "Show panels" : "Full width"}
          </Button>
          <Button type="button" variant="ghost" onClick={cancel} disabled={pending || exiting} className="max-lg:min-h-11">Cancel</Button>
          <Button type="button" onClick={save} disabled={pending || exiting || !dirty || !name.trim()} className="max-lg:min-h-11">{pending || exiting ? "Saving…" : "Save changes"}</Button>
        </div>
        {error && <p className="w-full text-sm text-critical-ink" role="alert">{error}</p>}
      </div>
      <p className="text-xs text-text-3 md:hidden">On a phone you can change or remove widgets. Move and resize them on a larger screen.</p>

      <EditorPanels
        wide={wide}
        leftLabel="Dashboard widgets"
        left={widgetsPanel}
        rightLabel={settingsTitle}
        right={<><p className="type-card-title mb-3">{settingsTitle}</p>{settings}</>}
        centre={
          <div className="flex flex-col gap-4">
            {widgets.length === 0 && (
              <button type="button" onClick={() => setLibrary(true)} className="flex flex-col items-center gap-1 rounded-xl border border-dashed border-border px-6 py-12 text-center hover:bg-surface cursor-pointer">
                <Plus className="h-5 w-5 text-text-3" aria-hidden />
                <span className="text-sm font-medium">Add your first widget</span>
                <span className="text-xs text-text-3">KPIs, charts and tables from ads, GA4, Search Console, Business Profile, CallRail, social and rankings.</span>
              </button>
            )}
            <EditableGrid widgets={widgets} onChange={setWidgets} onWidgetChanged={preview} onAnnounce={setAnnounce} data={data} currency={currency} slots={slots} clientId={clientId} linked={linked} settingsId={widgetId} onSettings={selectWidget} />
          </div>
        }
      />
      <p className="sr-only" aria-live="polite">{announce}</p>

      <SettingsDrawer open={drawer && !!selectedWidget} title={settingsTitle} onClose={() => { setDrawer(false); setWidgetId(null); }} desktopToo={wide}>
        {settings}
      </SettingsDrawer>

      {library && <WidgetLibrary linked={linked} templateMode={!clientId} onAdd={add} onClose={() => setLibrary(false)} full={widgets.length >= MAX_WIDGETS} />}

      {leaveTo && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 sm:items-center" role="presentation" onClick={() => setLeaveTo(null)}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="leave-title" className="flex w-full max-w-sm flex-col gap-3 rounded-xl border border-border bg-surface p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <p id="leave-title" className="font-semibold">Discard unsaved changes?</p>
            <p className="text-sm text-text-2">Your changes to this dashboard haven&apos;t been saved.</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" autoFocus onClick={() => setLeaveTo(null)}>Keep editing</Button>
              <Button type="button" variant="destructive" onClick={() => go(leaveTo)}>Discard changes</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
