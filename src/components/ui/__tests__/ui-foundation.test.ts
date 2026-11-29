import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EMPTY_COPY, EMPTY_KINDS } from "@/lib/empty-states";
import { STATUS_TONES, StatusLabel } from "../status-label";
import { EmptyState } from "../empty-state";
import { Kpi, kpiChangeLabel } from "../kpi";
import { PageHeader } from "../page-header";
import { Disclosure } from "../disclosure";
import { AiUnavailable } from "@/components/ai/ai-unavailable";

type LabelProps = Parameters<typeof StatusLabel>[0];

describe("StatusLabel", () => {
  it("pairs every tone with an icon and words, never colour alone", () => {
    for (const tone of Object.keys(STATUS_TONES) as (keyof typeof STATUS_TONES)[]) {
      expect(STATUS_TONES[tone].icon).toBeTruthy();
      const html = renderToStaticMarkup(createElement(StatusLabel, { tone } as LabelProps, "Words"));
      expect(html).toContain("<svg");
      expect(html).toContain("Words");
    }
  });
  it("reads the detail to screen readers", () => {
    expect(renderToStaticMarkup(createElement(StatusLabel, { tone: "warning", detail: "3 days old" } as LabelProps, "Stale"))).toContain("(3 days old)");
  });
});

describe("EmptyState", () => {
  it("has one sentence for every kind and never a healthy tone", () => {
    expect(EMPTY_KINDS).toHaveLength(7);
    for (const k of EMPTY_KINDS) {
      expect(EMPTY_COPY[k].message.split(/[.!?](\s|$)/).filter((x) => x.trim()).length).toBeLessThanOrEqual(2);
      expect(EMPTY_COPY[k].tone).not.toBe("ok");
    }
  });
  it("renders one action at most, with the kind's default label", () => {
    const html = renderToStaticMarkup(createElement(EmptyState, { kind: "not-connected", title: "Website Traffic", action: { href: "/integrations" } }));
    expect(html).toContain("Website Traffic");
    expect(html).toContain("No account is connected yet.");
    expect(html).toContain(">Connect account<");
    expect(html.match(/<a /g)?.length).toBe(1);
  });
});

describe("Kpi", () => {
  it("words the change, so colour isn't the only signal", () => {
    expect(kpiChangeLabel(12.4)).toBe("Up 12%");
    expect(kpiChangeLabel(-3.27)).toBe("Down 3.3%");
    expect(kpiChangeLabel(0.01)).toBe("No change");
  });
  it("has no sparkline unless one is passed, and shows the comparison period", () => {
    const html = renderToStaticMarkup(createElement(Kpi, { name: "Calls", value: "128", change: { pct: 8, tone: "good" }, comparison: "vs Oct" }));
    expect(html).toContain("Up 8%");
    expect(html).toContain("vs Oct");
    expect(html).toContain(", better");
    expect(html).not.toContain("polyline");
  });
  it("says there's nothing to compare instead of inventing a change", () => {
    expect(renderToStaticMarkup(createElement(Kpi, { name: "Spend", value: "$0", change: { pct: null }, comparison: "vs Oct" }))).toContain("No comparison data");
  });
});

describe("PageHeader and Disclosure", () => {
  it("renders one h1 and a More menu only when there are secondary actions", () => {
    const plain = renderToStaticMarkup(createElement(PageHeader, { title: "Budgets" }));
    expect(plain.match(/<h1/g)?.length).toBe(1);
    expect(plain).not.toContain("More");
    const more = renderToStaticMarkup(createElement(PageHeader, { title: "Budgets", secondaryActions: [{ items: [{ href: "/x", label: "Export" }] }] }));
    expect(more).toContain("More");
  });
  it("is a real button tied to its hidden content", () => {
    const html = renderToStaticMarkup(createElement(Disclosure, { summary: "Details" } as Parameters<typeof Disclosure>[0], "Inside"));
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*aria-controls="([^"]+)"/);
    const id = html.match(/aria-controls="([^"]+)"/)![1];
    expect(html).toContain(`id="${id}" hidden=""`);
  });
});

describe("AI unavailable", () => {
  it("shows everyone the plain message and only admins the technical detail", () => {
    const manager = renderToStaticMarkup(createElement(AiUnavailable, { admin: false }));
    expect(manager).toContain("AI insights are currently unavailable.");
    expect(manager).not.toMatch(/ANTHROPIC|API key|Technical details/);
    const admin = renderToStaticMarkup(createElement(AiUnavailable, { admin: true }));
    expect(admin).toContain("Technical details");
    expect(admin).toContain("ANTHROPIC_API_KEY");
  });
});
