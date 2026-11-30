import { describe, expect, it } from "vitest";
import { infoTipName } from "../info-tip";

describe("infoTipName", () => {
  it("asks 'What is …?' for a metric name", () => {
    expect(infoTipName("Ad spend")).toBe("What is ad spend?");
  });
  it("keeps phrases readable instead of 'What is about …?'", () => {
    expect(infoTipName("About these figures")).toBe("About these figures");
    expect(infoTipName("About the Action Center")).toBe("About the Action Center");
    expect(infoTipName("What clients see")).toBe("About what clients see");
    expect(infoTipName("Who gets alerts")).toBe("About who gets alerts");
  });
});
