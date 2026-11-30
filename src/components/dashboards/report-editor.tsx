"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, BarChart3, Hash, Maximize2, Minimize2, Plus, RotateCcw, Settings2, Trash2 } from "lucide-react";
import type { MetricSource } from "@/lib/metrics-registry";
import type { PlatformKey } from "@/lib/platforms";
import type { DashboardWidget } from "@/lib/dashboards/types";
import type { DashboardData } from "@/lib/dashboards/widget-data";
import { MAX_WIDGETS, parseWidgets } from "@/lib/dashboards/parse";
import { newWidgetId, placeNew } from "@/lib/dashboards/layout";
import { allWidgets, availableSectionTypes, MAX_SECTIONS, newSection, SECTION_TYPE, SECTION_TYPES, type ReportLayout, type ReportSection, type SectionType } from "@/lib/dashboards/report-sections";
import { previewWidgetAction, type DashboardResult } from "@/server/dashboards/actions";
import { setReportFirstViewAction } from "@/server/dashboards/report-actions";
import { REPORT_VIEW_LABEL, REPORT_VIEWS, type ReportView } from "@/lib/report-view";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/components/ui/cn";
import type { AdSlots } from "./widget-view";
import { WidgetLibrary, type LibraryTab, type WidgetDraft } from "./widget-library";
import { EditableGrid } from "./editable-grid";
import { sameWidget } from "./dashboard-editor";
import { WidgetSettings } from "./widget-settings";
import { EditorPanels, PanelItem, SettingsDrawer, usePanelsShown, useWide } from "./editor-panels";
import { applyWidgetSettings, moveSection, removeSection as withoutSection, selectionAfterRemove, widgetOutline } from "@/lib/dashboards/editor";
import { KIND_LABEL, widgetTitle } from "@/lib/dashboards/describe";

/** The library tab that matches a section (its main data source). */
const TAB_OF: Record<SectionType, LibraryTab> = { google_ads: "ads", meta_ads: "ads", microsoft_ads: "ads", lsa: "ads", ads: "ads", callrail: "callrail", seo: "gsc", ga4: "ga4", site_audit: "audit", pacing: "ads" };

type Target = { sectionId: string; kind: "kpi" | "line" } | null;

/** Available sections, grouped by where their data comes from. */
const SECTION_GROUPS: { label: string; types: SectionType[] }[] = [
  { label: "Advertising", types: ["google_ads", "meta_ads", "microsoft_ads", "lsa", "ads", "pacing"] },
  { label: "Calls", types: ["callrail"] },
  { label: "Search and website health", types: ["seo", "site_audit"] },
  { label: "Website traffic", types: ["ga4"] },
];

/**
 * Edit Report, a mode of its own: a sticky bar keeps Save and Cancel and the
 * layout controls (Add Section grouped by data source, Reset to Default, which
 * view clients open on) in reach however long the report is. Below, the
 * report's content: the Performance Summary and its controls, then each
 * section with its configuration (title, start collapsed, Options: Add Metric,
 * Add Chart, Move Up/Down, Remove) and its drag-and-drop widget grid.
 * Nothing is saved until Save Changes; leaving with changes asks first.
 */
export function ReportEditor({
  layout: initial,
  defaults,
  data: initialData,
  currency,
  slots,
  clientId,
  linked,
  rangeParams,
  doneHref,
  saveAction,
  slotsByPlatform = {},
  summary,
  summaryControls,
  firstView: initialFirstView = "detailed",
}: {
  layout: ReportLayout;
  defaults: ReportLayout;
  data: DashboardData;
  currency: string;
  slots?: AdSlots;
  clientId: string;
  linked: MetricSource[];
  rangeParams: { range?: string; compare?: string; from?: string; to?: string };
  doneHref: string;
  saveAction: (layout: ReportLayout) => Promise<DashboardResult>;
  /** Campaign tables limited to one platform, for Google Ads / Meta Ads… sections. */
  slotsByPlatform?: Partial<Record<PlatformKey, AdSlots>>;
  /** The Performance Summary with its edit controls, shown above the sections. */
  summary?: ReactNode;
  /** The summary's own controls (Regenerate, shown to client), in the Settings panel when the summary is selected. */
  summaryControls?: ReactNode;
  /** Which view client logins, shared links and the PDF open on; saved with Save Changes. */
  firstView?: ReportView;
}) {
  const [layout, setLayout] = useState(initial);
  const [data, setData] = useState<DashboardData>(initialData);
  const [target, setTarget] = useState<Target>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  /** A type already in the report that was clicked once: a second click adds another instance. */
  const [confirmDup, setConfirmDup] = useState<SectionType | null>(null);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const [pending, start] = useTransition();
  const leaving = useRef(false);
  /** Saved and on the way back: the navigation runs outside the save transition, so it can't be left pending. */
  const [exiting, setExiting] = useState(false);
  const [firstView, setFirstView] = useState<ReportView>(initialFirstView);
  /** The section shown in the centre and configured on the right ("summary": the Performance Summary). */
  const [selected, setSelected] = useState<string>(() => initial.sections[0]?.id ?? "summary");
  /** The widget whose settings the right panel (or the drawer) shows. */
  const [widgetId, setWidgetId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [wide, setWide] = useWide("mn:report-editor-wide");
  const panelsShown = usePanelsShown();
  const dirty = useMemo(() => JSON.stringify(layout) !== JSON.stringify(initial) || firstView !== initialFirstView, [layout, initial, firstView, initialFirstView]);
  const total = allWidgets(layout).length;
  const available = availableSectionTypes(linked);
  const initialWidgets = useMemo(() => allWidgets(initial), [initial]);

  const preview = useCallback(
    (w: DashboardWidget, platform?: PlatformKey) => {
      if (w.kind === "text") return setData((d) => ({ ...d, [w.id]: { kind: "text" } }));
      if (w.kind === "pacing" || w.kind === "campaigns") {
        const kind = w.kind;
        return setData((d) => ({ ...d, [w.id]: { kind } }));
      }
      setData((d) => {
        const n = { ...d };
        delete n[w.id];
        return n;
      });
      previewWidgetAction(clientId, w, rangeParams, platform)
        .then((res) => setData((d) => ({ ...d, [w.id]: res })))
        .catch(() => setData((d) => ({ ...d, [w.id]: { kind: "empty", reason: "no_data", source: null, message: "Preview unavailable. It will load after saving." } })));
    },
    [clientId, rangeParams],
  );

  // A new date range: saved widgets get fresh data from the page; refresh the others.
  const rangeKey = JSON.stringify(rangeParams);
  const firstRange = useRef(rangeKey);
  useEffect(() => {
    if (firstRange.current === rangeKey) return;
    firstRange.current = rangeKey;
    setData(initialData);
    for (const s of layout.sections) for (const w of s.widgets) if (!sameWidget(initialWidgets.find((x) => x.id === w.id), w)) preview(w, SECTION_TYPE[s.type].platform);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeKey]);

  // Unsaved-changes protection: closing the tab, and links to other pages.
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
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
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

  // Close the open menus on Escape or a click elsewhere.
  useEffect(() => {
    if (!menu && !addOpen) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as HTMLElement).closest("[data-report-menu]")) {
        setMenu(null);
        setAddOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menu, addOpen]);

  const go = (href: string) => {
    leaving.current = true;
    // A full page load: router.push (with or without refresh) sometimes never completed after
    // saving, leaving "Saving…" on screen; a load always shows the saved layout.
    window.location.assign(href);
  };

  const setSection = (id: string, patch: (s: ReportSection) => ReportSection) => setLayout((l) => ({ ...l, sections: l.sections.map((s) => (s.id === id ? patch(s) : s)) }));

  const move = (id: string, dir: -1 | 1) => {
    setLayout((l) => moveSection(l, id, dir));
    setMenu(null);
    setAnnounce(dir < 0 ? "Section moved up." : "Section moved down.");
  };

  const removeSection = (id: string) => {
    if (selected === id) setSelected(selectionAfterRemove(layout.sections.map((s) => s.id), id) ?? "summary");
    setWidgetId(null);
    setLayout((l) => withoutSection(l, id));
    setMenu(null);
    setAnnounce("Section removed. The integration stays connected; add the section back any time with Add section.");
  };

  const addSection = (type: SectionType) => {
    if (layout.sections.some((s) => s.type === type) && confirmDup !== type) return setConfirmDup(type);
    setConfirmDup(null);
    if (layout.sections.length >= MAX_SECTIONS) return setError(`A report can have up to ${MAX_SECTIONS} sections.`);
    const s = newSection(type, layout.sections, linked);
    if (total + s.widgets.length > MAX_WIDGETS) return setError(`A report can have up to ${MAX_WIDGETS} widgets. Remove some first.`);
    setLayout((l) => ({ ...l, sections: [...l.sections, s], removed: l.removed.filter((t) => t !== type) }));
    s.widgets.forEach((w) => preview(w, SECTION_TYPE[type].platform));
    setAddOpen(false);
    setError(null);
    setSelected(s.id);
    setWidgetId(null);
    setAnnounce(`${s.title} section added at the end and selected.`);
    requestAnimationFrame(() => document.getElementById(`section-${s.id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };

  const addWidgets = (drafts: WidgetDraft[]) => {
    if (!target) return;
    const section = layout.sections.find((s) => s.id === target.sectionId);
    if (!section) return;
    let next = section.widgets;
    const added: DashboardWidget[] = [];
    for (const dft of drafts) {
      if (total + added.length >= MAX_WIDGETS) break;
      const w = { ...dft, ...placeNew(next, dft.kind, newWidgetId()) } as DashboardWidget;
      const ok = parseWidgets([w]);
      if (!ok.ok) {
        setError(ok.error);
        continue;
      }
      next = [...next, ok.widgets[0]];
      added.push(ok.widgets[0]);
    }
    if (!added.length) return;
    setSection(section.id, (s) => ({ ...s, widgets: next }));
    added.forEach((w) => preview(w, SECTION_TYPE[section.type].platform));
    setError(null);
    setAnnounce(`${added.length} widget${added.length === 1 ? "" : "s"} added to ${section.title}.`);
    requestAnimationFrame(() => document.getElementById(`widget-${added[0].id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };

  const reset = () => {
    setLayout(defaults);
    setSelected(defaults.sections[0]?.id ?? "summary");
    setWidgetId(null);
    setError(null);
    for (const s of defaults.sections) for (const w of s.widgets) if (!sameWidget(initialWidgets.find((x) => x.id === w.id), w)) preview(w, SECTION_TYPE[s.type].platform);
    setAnnounce("Report reset to the default sections. Save Changes to keep it.");
  };

  const save = () =>
    start(async () => {
      setError(null);
      try {
        if (firstView !== initialFirstView) {
          const v = await setReportFirstViewAction(clientId, firstView);
          if (!v.ok) return setError(v.error);
        }
        if (JSON.stringify(layout) !== JSON.stringify(initial)) {
          const res = await saveAction(layout);
          if (!res.ok) return setError(res.error);
        }
        setExiting(true);
        go(doneHref);
      } catch {
        setError("The report couldn't be saved. Check your connection and try again.");
      }
    });
  const cancel = () => (dirty ? setLeaveTo(doneHref) : go(doneHref));

  const targetSection = target ? layout.sections.find((s) => s.id === target.sectionId) : null;
  const current = selected === "summary" ? null : layout.sections.find((s) => s.id === selected) ?? null;
  const currentIndex = current ? layout.sections.indexOf(current) : -1;
  const selectedWidget = current && widgetId ? current.widgets.find((w) => w.id === widgetId) ?? null : null;
  const slotsFor = (s: ReportSection) => (SECTION_TYPE[s.type].platform && slotsByPlatform[SECTION_TYPE[s.type].platform!]) || slots;

  const select = (id: string) => {
    setSelected(id);
    setWidgetId(null);
  };
  /** Settings for a section or widget: the right panel on desktop, the drawer otherwise (or when the panels are hidden). */
  const openSettings = (sectionId: string, wId: string | null = null) => {
    setSelected(sectionId);
    setWidgetId(wId);
    setDrawer(!panelsShown() || wide);
  };
  const onWidgetSettings = (sectionId: string) => (id: string | null) => {
    if (id === null) {
      setWidgetId(null);
      setDrawer(false);
      return;
    }
    openSettings(sectionId, id);
  };
  const applyWidget = (s: ReportSection, w: DashboardWidget) => {
    const r = applyWidgetSettings(s.widgets, w);
    setSection(s.id, (x) => ({ ...x, widgets: r.widgets }));
    if (r.changed) preview(w, SECTION_TYPE[s.type].platform);
    setDrawer(false);
    setAnnounce("Widget updated.");
  };
  const removeWidget = (s: ReportSection, id: string) => {
    setSection(s.id, (x) => ({ ...x, widgets: x.widgets.filter((w) => w.id !== id) }));
    setWidgetId(null);
    setDrawer(false);
    setAnnounce("Widget removed.");
  };
  const widgetCount = (n: number) => `${n} widget${n === 1 ? "" : "s"}`;

  /** Right panel / drawer: only the selected section's or widget's controls. */
  const settings = (
    <div className="flex flex-col gap-4">
      {current && selectedWidget ? (
        <>
          <button type="button" onClick={() => setWidgetId(null)} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 self-start rounded text-sm text-text-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring lg:min-h-8">
            <ArrowLeft className="h-4 w-4" aria-hidden /> {current.title}
          </button>
          <WidgetSettings
            key={`${selectedWidget.id}-${selectedWidget.x}-${selectedWidget.y}-${selectedWidget.w}-${selectedWidget.h}`}
            panel
            widget={selectedWidget}
            linked={linked}
            onApply={(w) => applyWidget(current, w)}
            onRemove={() => removeWidget(current, selectedWidget.id)}
            onClose={() => { setWidgetId(null); setDrawer(false); }}
          />
        </>
      ) : current ? (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`title-${current.id}`}>Section title</Label>
            <Input id={`title-${current.id}`} value={current.title} maxLength={80} onChange={(e) => setSection(current.id, (x) => ({ ...x, title: e.target.value }))} />
            {SECTION_TYPE[current.type].title !== current.title && <p className="text-xs text-text-3">{SECTION_TYPE[current.type].title}</p>}
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm lg:min-h-0">
            <input type="checkbox" checked={!!current.collapsed} onChange={(e) => setSection(current.id, (x) => ({ ...x, collapsed: e.target.checked || undefined }))} className="h-4 w-4" />
            Start collapsed
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" className="max-lg:min-h-11" onClick={() => { setTarget({ sectionId: current.id, kind: "kpi" }); setDrawer(false); }}><Hash className="h-4 w-4" aria-hidden /> Add metric</Button>
            <Button type="button" variant="outline" size="sm" className="max-lg:min-h-11" onClick={() => { setTarget({ sectionId: current.id, kind: "line" }); setDrawer(false); }}><BarChart3 className="h-4 w-4" aria-hidden /> Add chart</Button>
          </div>
          {current.widgets.length > 0 && (
            <div className="flex flex-col gap-1">
              <p className="text-xs font-semibold text-text-2">Widgets</p>
              <ul className="flex flex-col">
                {widgetOutline(current.widgets).map((w) => {
                  const title = widgetTitle(w) || KIND_LABEL[w.kind];
                  return (
                    <li key={w.id}>
                      <button type="button" onClick={() => openSettings(current.id, w.id)} className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring lg:min-h-9">
                        <Settings2 className="h-3.5 w-3.5 shrink-0 text-text-3" aria-hidden />
                        <span className="min-w-0 flex-1 truncate">{title}</span>
                        <span className="shrink-0 text-xs text-text-3">{KIND_LABEL[w.kind]}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2 border-t border-border pt-3">
            <Button type="button" variant="ghost" size="sm" className="max-lg:min-h-11" disabled={currentIndex <= 0} onClick={() => move(current.id, -1)}><ArrowUp className="h-4 w-4" aria-hidden /> Move up</Button>
            <Button type="button" variant="ghost" size="sm" className="max-lg:min-h-11" disabled={currentIndex === layout.sections.length - 1} onClick={() => move(current.id, 1)}><ArrowDown className="h-4 w-4" aria-hidden /> Move down</Button>
            <Button type="button" variant="ghost" size="sm" className="text-text-2 hover:text-critical-ink max-lg:min-h-11" onClick={() => { removeSection(current.id); setDrawer(false); }}><Trash2 className="h-4 w-4" aria-hidden /> Remove section</Button>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-3">
          {summaryControls && <div className="flex flex-wrap items-center gap-2">{summaryControls}</div>}
          <p className="text-xs text-text-3">Edit and approve the wording on the summary itself.</p>
        </div>
      )}
    </div>
  );
  const settingsTitle = selectedWidget ? "Widget settings" : current ? "Section settings" : "Performance Summary";

  /** One section as the client will see it, with its editable grid. */
  const sectionBlock = (s: ReportSection) => (
    <section key={s.id} id={`section-${s.id}`} aria-label={s.title} className={cn("flex flex-col gap-3 rounded-xl border border-dashed border-border p-3", wide && selected === s.id && "border-solid border-border-strong")}>
      <div className="flex items-center gap-2">
        <h2 className="type-card-title min-w-0 flex-1 truncate">{s.title}</h2>
        <span className="hidden text-xs text-text-3 sm:inline">{widgetCount(s.widgets.length)}</span>
        <Button type="button" variant="outline" size="sm" className={cn("max-lg:min-h-11", !wide && "min-[1400px]:hidden")} onClick={() => openSettings(s.id)} aria-label={`Settings for ${s.title}`}>
          <Settings2 className="h-4 w-4" aria-hidden /> Settings
        </Button>
      </div>
      {s.widgets.length === 0 ? (
        <button type="button" onClick={() => setTarget({ sectionId: s.id, kind: "kpi" })} className="cursor-pointer rounded-lg border border-dashed border-border px-4 py-6 text-sm text-text-2 hover:bg-surface">
          This section is empty. Add a metric or chart.
        </button>
      ) : (
        <EditableGrid
          widgets={s.widgets}
          onChange={(ws) => setSection(s.id, (x) => ({ ...x, widgets: ws }))}
          onWidgetChanged={(w) => preview(w, SECTION_TYPE[s.type].platform)}
          onAnnounce={setAnnounce}
          data={data}
          currency={currency}
          slots={slotsFor(s)}
          clientId={clientId}
          linked={linked}
          minRows={1}
          settingsId={selected === s.id ? widgetId : null}
          onSettings={onWidgetSettings(s.id)}
        />
      )}
    </section>
  );

  /** The summary, with its Settings (Regenerate, shown to client) one click away when the Settings panel isn't showing. */
  const summaryBlock = summary && (
    <div className="flex flex-col gap-2">
      {summaryControls && (
        <div className={cn("flex justify-end", !wide && "min-[1400px]:hidden")}>
          <Button type="button" variant="outline" size="sm" className="max-lg:min-h-11" onClick={() => { setSelected("summary"); setWidgetId(null); setDrawer(true); }} aria-label="Settings for Performance Summary">
            <Settings2 className="h-4 w-4" aria-hidden /> Settings
          </Button>
        </div>
      )}
      {summary}
    </div>
  );

  const addMenu = addOpen && (
    <div role="menu" aria-label="Available sections" className="absolute left-0 z-40 mt-1 flex max-h-[70vh] w-80 max-w-[calc(100vw-2rem)] flex-col gap-0.5 overflow-auto rounded-lg border border-border bg-surface p-1.5 shadow-lg">
      {SECTION_GROUPS.map((g) => (
        <div key={g.label} role="group" aria-label={g.label} className="flex flex-col gap-0.5">
          <p className="px-2.5 pt-1.5 pb-0.5 text-[11px] font-semibold tracking-wide text-text-3 uppercase">{g.label}</p>
          {SECTION_TYPES.filter((d) => g.types.includes(d.type)).map((d) => {
            const inReport = layout.sections.some((x) => x.type === d.type);
            const connected = available.includes(d.type);
            return (
              <button key={d.type} type="button" role="menuitem" onClick={() => addSection(d.type)} className="flex min-h-11 cursor-pointer flex-col items-start gap-0.5 rounded-md px-2.5 py-2 text-left hover:bg-surface-2">
                <span className="flex w-full items-center justify-between gap-2 text-sm font-medium">
                  {d.title}
                  <span className={cn("text-xs font-normal", confirmDup === d.type ? "text-brand-text" : "text-text-3")}>{confirmDup === d.type ? "Click again to add a second one" : inReport ? "Already in the report" : !connected ? "Not connected" : layout.removed.includes(d.type) ? "Removed · restore" : ""}</span>
                </span>
                <span className="text-xs text-text-3">{d.description}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );

  const sectionsPanel = (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5">
        <p className="type-card-title">Sections</p>
        <span className="text-xs text-text-3 tabular">{layout.sections.length}</span>
      </div>
      <ul className="flex flex-col py-1">
        {summary && <PanelItem label="Performance Summary" hint="Always first" selected={selected === "summary"} onSelect={() => select("summary")} />}
        {layout.sections.map((s, i) => (
          <PanelItem
            key={s.id}
            label={s.title || SECTION_TYPE[s.type].title}
            hint={widgetCount(s.widgets.length) + (s.collapsed ? " · collapsed" : "")}
            selected={selected === s.id}
            onSelect={() => select(s.id)}
            controls={
              <span className="flex shrink-0 flex-col">
                <button type="button" disabled={i === 0} onClick={() => move(s.id, -1)} aria-label={`Move ${s.title} up`} className="flex h-6 w-7 cursor-pointer items-center justify-center rounded text-text-3 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring disabled:cursor-not-allowed disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" aria-hidden /></button>
                <button type="button" disabled={i === layout.sections.length - 1} onClick={() => move(s.id, 1)} aria-label={`Move ${s.title} down`} className="flex h-6 w-7 cursor-pointer items-center justify-center rounded text-text-3 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring disabled:cursor-not-allowed disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" aria-hidden /></button>
              </span>
            }
          />
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-1 border-t border-border p-2">
        <Button type="button" variant="ghost" size="sm" className="justify-start" data-report-menu onClick={() => { setAddOpen(true); setConfirmDup(null); }}>
          <Plus className="h-4 w-4" aria-hidden /> Add section
        </Button>
        <Button type="button" variant="ghost" size="sm" className="justify-start" onClick={reset} disabled={pending}>
          <RotateCcw className="h-4 w-4" aria-hidden /> Reset to default
        </Button>
      </div>
    </>
  );

  const centre = (
    <div className="flex flex-col gap-4">
      {wide ? (
        <>
          {summaryBlock}
          {layout.sections.map(sectionBlock)}
        </>
      ) : (
        <>
          {/* Phones and tablets: pick the section here; its settings open in a drawer. */}
          <div className="flex flex-wrap items-end gap-2 lg:hidden">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Label htmlFor="report-section-picker">Section</Label>
              <select id="report-section-picker" value={selected} onChange={(e) => select(e.target.value)} className="h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-text">
                {summary && <option value="summary">Performance Summary</option>}
                {layout.sections.map((s, i) => <option key={s.id} value={s.id}>{`${i + 1}. ${s.title || SECTION_TYPE[s.type].title}`}</option>)}
              </select>
            </div>
          </div>
          {selected === "summary" ? summaryBlock : current ? sectionBlock(current) : null}
        </>
      )}
      {layout.sections.length === 0 && (
        <button type="button" onClick={() => setAddOpen(true)} data-report-menu className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed border-border px-6 py-12 text-center hover:bg-surface">
          <Plus className="h-5 w-5 text-text-3" aria-hidden />
          <span className="text-sm font-medium">Add a section</span>
          <span className="text-xs text-text-3">Advertising, Calls, SEO, Website Traffic or Budgets.</span>
        </button>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="sticky top-[5.75rem] z-30 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl border border-border bg-surface/95 px-4 py-2.5 shadow-sm backdrop-blur md:top-12">
        <div className="flex min-w-0 items-center gap-2">
          <p className="text-sm font-semibold">Editing report</p>
          <span className="hidden text-xs text-text-3 sm:inline">
            {layout.sections.length} section{layout.sections.length === 1 ? "" : "s"} · {total}/{MAX_WIDGETS} widgets{dirty && " · unsaved changes"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          <Button type="button" variant="ghost" onClick={cancel} disabled={pending || exiting} className="max-sm:min-h-11 max-sm:flex-1">Cancel</Button>
          <Button type="button" onClick={save} disabled={pending || exiting || !dirty} className="max-sm:min-h-11 max-sm:flex-1">{pending || exiting ? "Saving…" : "Save changes"}</Button>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 border-t border-border pt-2">
          <div className="relative" data-report-menu>
            <Button type="button" variant="outline" size="sm" className="max-lg:min-h-11" onClick={() => { setAddOpen((o) => !o); setConfirmDup(null); }} aria-expanded={addOpen} aria-haspopup="menu">
              <Plus className="h-4 w-4" aria-hidden /> Add section
            </Button>
            {addMenu}
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={reset} disabled={pending} className={cn("max-lg:min-h-11", !wide && "lg:hidden")}>
            <RotateCcw className="h-4 w-4" aria-hidden /> Reset to default
          </Button>
          <span className="ml-auto flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-xs text-text-2">
              Clients open on
              <select value={firstView} onChange={(e) => setFirstView(e.target.value as ReportView)} className="h-8 rounded-md border border-border bg-surface px-2 text-sm text-text max-lg:h-11">
                {REPORT_VIEWS.map((v) => <option key={v} value={v}>{REPORT_VIEW_LABEL[v]}</option>)}
              </select>
            </label>
            <Button type="button" variant="ghost" size="sm" className="hidden lg:inline-flex" aria-pressed={wide} onClick={() => { setWide(!wide); setDrawer(false); }} title={wide ? "Show the Sections and Settings panels" : "Hide the side panels to see the whole report"}>
              {wide ? <Minimize2 className="h-4 w-4" aria-hidden /> : <Maximize2 className="h-4 w-4" aria-hidden />} {wide ? "Show panels" : "Full width"}
            </Button>
          </span>
        </div>
        {error && <p className="w-full text-sm text-critical-ink" role="alert">{error}</p>}
      </div>
      <p className="text-xs text-text-3 md:hidden">On a phone you can change or remove widgets. Move and resize them on a larger screen.</p>

      <EditorPanels wide={wide} leftLabel="Report sections" left={sectionsPanel} centre={centre} rightLabel={settingsTitle} right={<><p className="type-card-title mb-3">{settingsTitle}</p>{settings}</>} />
      <p className="sr-only" aria-live="polite">{announce}</p>

      <SettingsDrawer open={drawer} title={settingsTitle} onClose={() => { setDrawer(false); setWidgetId(null); }} desktopToo={wide}>
        {settings}
      </SettingsDrawer>

      {targetSection && (
        <WidgetLibrary
          key={`${targetSection.id}-${target!.kind}`}
          heading={`Add to ${targetSection.title}`}
          linked={linked}
          templateMode={false}
          initialTab={TAB_OF[targetSection.type]}
          initialKind={target!.kind}
          onAdd={addWidgets}
          onClose={() => setTarget(null)}
          full={total >= MAX_WIDGETS}
        />
      )}

      {leaveTo && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 sm:items-center" role="presentation" onClick={() => setLeaveTo(null)}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="leave-title" className="flex w-full max-w-sm flex-col gap-3 rounded-xl border border-border bg-surface p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <p id="leave-title" className="font-semibold">Discard unsaved changes?</p>
            <p className="text-sm text-text-2">Your changes to this report haven&apos;t been saved.</p>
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

