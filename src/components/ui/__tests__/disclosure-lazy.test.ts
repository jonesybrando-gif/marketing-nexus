import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Disclosure } from "../disclosure";

type Props = Parameters<typeof Disclosure>[0];

describe("Disclosure lazy (optional)", () => {
  it("keeps content in the page by default, as before", () => {
    expect(renderToStaticMarkup(createElement(Disclosure, { summary: "Details" } as Props, "Inside"))).toContain("Inside");
  });
  it("leaves closed content out of the page until it first opens", () => {
    const closed = renderToStaticMarkup(createElement(Disclosure, { summary: "Details", lazy: true } as Props, "Inside"));
    expect(closed).not.toContain("Inside");
    // The button still points at the (empty) region, so it stays accessible.
    expect(closed).toMatch(/aria-controls="([^"]+)"/);
    const open = renderToStaticMarkup(createElement(Disclosure, { summary: "Details", lazy: true, defaultOpen: true } as Props, "Inside"));
    expect(open).toContain("Inside");
  });
});
