import { InteractionDemo } from "./interaction-demo";
import type { Metadata } from "next";
import { Suspense } from "react";
import { ChevronRight, Download, FileText, Pencil, Plus, Share2 } from "lucide-react";
import { requireAdmin } from "@/server/access";
import { prisma } from "@/server/db";
import { brandStyle, contrastRatio } from "@/lib/brand-color";
import { PALETTE, TYPE_SCALE } from "@/lib/design-tokens";
import { PageHeader } from "@/components/ui/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { StatusLabel } from "@/components/ui/status-label";
import { Kpi } from "@/components/ui/kpi";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { EmptyState } from "@/components/ui/empty-state";
import { Banner } from "@/components/ui/banner";
import { Badge } from "@/components/ui/badge";
import { InfoTip } from "@/components/ui/info-tip";
import { Menu } from "@/components/ui/menu";
import { FilterDrawer } from "@/components/ui/filter-drawer";
import { Input, Label, Select } from "@/components/ui/input";
import { RowChevron, TBody, TD, TH, THead, TR, Table } from "@/components/ui/table";
import { BudgetStatus } from "@/components/status-dot";
import { RangeControls } from "@/components/range-controls";

// Internal design-system preview (UX refinement Phase A). Staff admins only, not in the navigation,
// never indexed. It renders the real shared components with the staff palette, so approving this
// page approves what every screen inherits.
export const metadata: Metadata = { title: "Design system", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const fmt = (n: number) => `${n.toFixed(1)}:1`;

function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="flex flex-col gap-3" aria-labelledby={`ds-${title}`}>
      <div>
        <h2 id={`ds-${title}`} className="type-section-title">{title}</h2>
        {note && <p className="type-small text-text-2">{note}</p>}
      </div>
      {children}
    </section>
  );
}

export default async function DesignSystemPage() {
  const user = await requireAdmin();
  const agency = await prisma.agency.findUniqueOrThrow({ where: { id: user.agencyId }, select: { name: true, brandColor: true } });
  const surface = "#ffffff";
  const background = "#f7f7f5";

  return (
    <div className="flex flex-col gap-10">
      <PageHeader
        title="Design system"
        description="Phase A preview: the staff palette, type scale and shared components."
        primaryAction={<Button type="button"><Plus className="h-4 w-4" aria-hidden /> Primary action</Button>}
        secondaryActions={[{ heading: "Export", items: [{ href: "#pdf", label: "Download PDF", icon: <FileText className="h-4 w-4" aria-hidden /> }, { href: "#csv", label: "Download CSV", icon: <Download className="h-4 w-4" aria-hidden /> }] }]}
        meta={<span>Internal · not linked in navigation · admins only</span>}
      />

      <Section title="Colour" note="Contrast is WCAG 2.x, measured on white cards and on the page background.">
        <div className="card-frame overflow-hidden">
          <Table aria-label="Palette">
            <THead>
              <tr>
                <TH>Token</TH>
                <TH>Role</TH>
                <TH className="text-right">On card</TH>
                <TH className="text-right">On page</TH>
                <TH className="text-right">Text on it</TH>
              </tr>
            </THead>
            <TBody>
              {PALETTE.map((t) => (
                <TR key={t.name}>
                  <TD>
                    <span className="flex items-center gap-3">
                      <span className="h-8 w-8 shrink-0 rounded-md ring-1 ring-inset ring-black/10" style={{ background: t.hex }} aria-hidden />
                      <span className="flex flex-col">
                        <code className="font-medium text-text">--{t.name}</code>
                        <span className="type-small text-text-3">{t.hex}</span>
                      </span>
                    </span>
                  </TD>
                  <TD className="whitespace-normal text-text-2">{t.role}</TD>
                  <TD className="text-right">{t.on ? fmt(contrastRatio(t.hex, surface)) : "—"}</TD>
                  <TD className="text-right">{t.on ? fmt(contrastRatio(t.hex, background)) : "—"}</TD>
                  <TD className="text-right">{t.inkOn ? <span className="rounded px-2 py-0.5 font-semibold" style={{ background: t.hex, color: t.inkOn }}>{fmt(contrastRatio(t.inkOn, t.hex))}</span> : "—"}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="card-frame card-pad flex flex-col gap-2">
            <h3 className="type-card-title">Orange is for action, amber is for status</h3>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button">Review budget</Button>
              <StatusLabel tone="warning">Expected to go over budget</StatusLabel>
            </div>
            <p className="type-small text-text-2">The brand orange (hue 25°) only fills buttons and marks active navigation. Amber is a yellower hue (45°), always paired with a triangle icon and words.</p>
          </div>
          <div className="card-frame card-pad flex flex-col gap-2" style={brandStyle(agency.brandColor)} data-client-preview>
            <h3 className="type-card-title">Client-facing views use the agency colour</h3>
            <div className="flex flex-wrap items-center gap-3">
              <span className={buttonVariants()}>Download PDF</span>
              <span className="text-sm font-medium text-brand-text">View detailed report</span>
            </div>
            <p className="type-small text-text-2">{agency.name}: {agency.brandColor}. Applied to the client portal, share links, PDFs, emails and Preview as client. The staff workspace always uses the palette above.</p>
          </div>
        </div>
      </Section>

      <Section title="Type scale">
        <div className="card-frame divide-y divide-border">
          {TYPE_SCALE.map((t) => (
            <div key={t.cls} className="grid gap-1 px-4 py-3 md:grid-cols-[12rem_1fr] md:items-baseline md:px-5">
              <div className="flex flex-col">
                <span className="text-sm font-medium">{t.name}</span>
                <span className="type-small text-text-3">{t.size}</span>
              </div>
              <span className={t.cls === "type-th" ? "type-th" : `${t.cls} text-text`}>{t.sample}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Buttons" note="One primary per area. Secondary is outlined, tertiary is text only. Icons always come with a label.">
        <div className="card-frame card-pad flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button"><Share2 className="h-4 w-4" aria-hidden /> Share report</Button>
            <Button type="button" variant="outline"><Pencil className="h-4 w-4" aria-hidden /> Edit report</Button>
            <Button type="button" variant="ghost">Cancel</Button>
            <Button type="button" variant="link">View all issues</Button>
            <Button type="button" variant="destructive">Delete budget</Button>
            <Button type="button" disabled>Disabled</Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" size="sm">Small primary</Button>
            <Button type="button" size="sm" variant="outline">Small secondary</Button>
            <Menu label="More" sections={[{ items: [{ href: "#m-pdf", label: "Download PDF", hint: "This month" }, { href: "#m-csv", label: "Download CSV" }] }]} />
            <FilterDrawer activeCount={1} resetHref="/dev/design">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ds-owner">Owner</Label>
                <Select id="ds-owner" defaultValue="me"><option value="me">Assigned to me</option><option value="all">Everyone</option></Select>
              </div>
            </FilterDrawer>
          </div>
          <div className="flex flex-wrap items-end justify-end gap-2 border-t border-border pt-4">
            <span className="mr-auto type-small text-good-ink" role="status">Saved</span>
            <Button type="button" variant="ghost">Cancel</Button>
            <Button type="button">Save Changes</Button>
          </div>
        </div>
      </Section>

      <Section title="Confirm and notify" note="One dialog for every confirmation (Cancel first, then the action). A toast only when the result isn't visible where you clicked.">
        <div className="card-frame card-pad"><InteractionDemo /></div>
      </Section>

      <Section title="Status" note="Icon and words, never colour alone. Red is urgent, amber is watch, green is on track, grey is not judged.">
        <div className="card-frame card-pad flex flex-col gap-4">
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <StatusLabel tone="attention">Already over budget</StatusLabel>
            <StatusLabel tone="warning">Expected to finish under budget</StatusLabel>
            <StatusLabel tone="ok">On track</StatusLabel>
            <StatusLabel tone="setup">Setup needed</StatusLabel>
            <StatusLabel tone="unavailable">Data unavailable</StatusLabel>
            <StatusLabel tone="info">Syncing</StatusLabel>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusLabel tone="attention" variant="soft">Critical</StatusLabel>
            <StatusLabel tone="warning" variant="soft">Warning</StatusLabel>
            <StatusLabel tone="ok" variant="soft">Approved</StatusLabel>
            <Badge>Draft</Badge>
            <Badge variant="info">Demo data</Badge>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <BudgetStatus state="OVERSPENDING" varianceMinor={98300} />
            <BudgetStatus state="UNDERSPENDING" varianceMinor={-75126} />
            <BudgetStatus state="ON_TARGET" />
            <BudgetStatus state="NO_BUDGET" />
          </div>
        </div>
      </Section>

      <Section title="KPI cards">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          <Kpi name="Monthly budget" value="$7,500" note="November" />
          <Kpi name="Spent so far" value="$6,299" change={{ pct: 14, tone: "neutral" }} comparison="vs Oct 1–28" />
          <Kpi name="Remaining" value="$1,201" note="2 days left" info="Monthly budget minus what has been spent so far." />
          <Kpi name="Needed per day" value="$601" note="To reach the budget" href="#ds-table" />
        </div>
      </Section>

      <Section title="Table and clickable rows" note="Rows that open something get a pointer, a hover wash and a chevron.">
        <div className="card-frame overflow-hidden" id="ds-table">
          <Table aria-label="Example budgets">
            <THead>
              <tr>
                <TH>Client</TH>
                <TH>Platform</TH>
                <TH className="text-right">Monthly budget</TH>
                <TH className="text-right">Budget used</TH>
                <TH>Needs adjustment</TH>
                <TH><span className="sr-only">Open</span></TH>
              </tr>
            </THead>
            <TBody>
              {[
                { c: "Summit HVAC", p: "Google Ads", b: "$7,500", u: "84%", s: <StatusLabel tone="warning">Expected to finish under budget</StatusLabel> },
                { c: "ABC Plumbing", p: "Google Ads", b: "$5,000", u: "120%", s: <StatusLabel tone="attention">Already over budget</StatusLabel> },
                { c: "Dental Group", p: "Meta Ads", b: "$3,000", u: "92%", s: <StatusLabel tone="ok">On track</StatusLabel> },
              ].map((r) => (
                <TR key={r.c} interactive>
                  <TD><a href="#ds-table" className="font-semibold text-text hover:underline">{r.c}</a></TD>
                  <TD className="text-text-2">{r.p}</TD>
                  <TD className="text-right">{r.b}</TD>
                  <TD className="text-right">{r.u}</TD>
                  <TD>{r.s}</TD>
                  <TD className="w-8 text-right"><RowChevron /></TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      </Section>

      <Section title="Alert row">
        <ul className="card-frame divide-y divide-border">
          {[
            { tone: "attention" as const, sev: "Urgent", client: "ABC Plumbing", issue: "Advertising budget exceeded", action: "Review budget" },
            { tone: "warning" as const, sev: "Warning", client: "Bright Smile", issue: "Expected to exceed budget", action: "Review budget" },
          ].map((a) => (
            <li key={a.client} className="row-link flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 md:px-5">
              <div className="flex min-w-0 flex-1 basis-64 flex-col gap-0.5">
                <span className="type-card-title">{a.client}</span>
                <span className="flex flex-wrap items-center gap-x-2 text-sm text-text-2">
                  <StatusLabel tone={a.tone}>{a.sev}</StatusLabel>
                  {a.issue}
                </span>
              </div>
              <a href="#ds-table" className={buttonVariants({ variant: "outline", size: "sm" })}>{a.action}</a>
              <ChevronRight className="row-chevron h-4 w-4 max-sm:hidden" aria-hidden />
            </li>
          ))}
          <li className="flex items-center gap-x-4 px-4 py-3.5 md:px-5">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="type-card-title">Summit HVAC</span>
              <span className="text-sm text-text-2">Suggested improvement · Raise the furnace campaign budget</span>
            </div>
            <Badge>Suggestion</Badge>
          </li>
        </ul>
      </Section>

      <Section title="Disclosure, banner and empty state">
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Daily briefing</CardTitle>
              <CardDescription>Written 6:02 am · internal only</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="type-body">Two clients lost data overnight; reconnect first, then review budgets.</p>
              <Disclosure summary="Details" hint="3 steps">
                <ol className="list-decimal pl-5 type-body text-text-2">
                  <li>Reconnect Peak Fitness.</li>
                  <li>Review ABC Plumbing&apos;s budget.</li>
                  <li>Check why Elite Chiropractic&apos;s spend stopped.</li>
                </ol>
              </Disclosure>
            </CardContent>
          </Card>
          <div className="flex flex-col gap-3">
            <Banner tone="critical" action={<Button type="button" size="sm" variant="outline">Reconnect</Button>}>
              <span className="font-medium">Microsoft Ads disconnected.</span> No new data since Nov 27.
            </Banner>
            <Banner tone="warning">December budgets aren&apos;t set for 11 clients yet.</Banner>
            <Disclosure variant="card" summary="Budget history" hint="6 changes">
              <p className="type-body text-text-2">The revision list goes here.</p>
            </Disclosure>
          </div>
        </div>
        <div className="card-frame">
          <EmptyState kind="not-connected" title="Calls" action={{ href: "#", label: "Connect CallRail" }} />
        </div>
      </Section>

      <Section title="Form controls, date range and help">
        <div className="card-frame card-pad flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ds-budget">Monthly budget</Label>
              <Input id="ds-budget" defaultValue="7,500" inputMode="decimal" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ds-platform" className="flex items-center gap-1">Platform <InfoTip label="Platform" text="Which ad platform this budget covers. Marketing Nexus never changes budgets in the platform." /></Label>
              <Select id="ds-platform" defaultValue="g"><option value="g">Google Ads</option><option value="m">Meta Ads</option></Select>
            </div>
          </div>
          <Suspense fallback={null}>
            <RangeControls preset="mtd" compare="previous_period" from="2026-11-01" to="2026-11-28" />
          </Suspense>
          <p className="type-small text-text-2">
            Confirmation dialogs: today the app uses the browser&apos;s own confirm box (11 places). A shared dialog is proposed for Phase B.
          </p>
        </div>
      </Section>
    </div>
  );
}
